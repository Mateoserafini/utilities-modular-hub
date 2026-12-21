import { createHash } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiErrorSchema, authResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { getEnv } from '../../../config/env';
import { closeDb, getDb } from '../../../config/db';
import { users } from '../../../db/schema';
import { resetDb } from '../../../test/db';
import { cookieValue, refreshCookieFrom, validRegistration } from '../../../test/auth-helpers';
import type { GoogleVerifier } from '../google-verifier';
import { MailerError, type MailMessage, type Mailer } from '../mailer';
import * as passwordModule from '../password';

const GENERIC_MESSAGE =
  'Si existe una cuenta con ese email, te mandamos un link para restablecer la contraseña.';
const RESET_DONE = 'Tu contraseña se actualizó. Iniciá sesión con la nueva.';
const INVALID_TOKEN = {
  code: 'INVALID_TOKEN',
  message: 'El link para restablecer la contraseña no es válido o venció. Pedí uno nuevo.',
};
const NEW_PASSWORD = 'nueva-clave-456';

type App = ReturnType<typeof createApp>;

function fakeMailer() {
  const sent: MailMessage[] = [];
  const mailer: Mailer = async (message) => {
    sent.push(message);
  };
  return { sent, mailer };
}

function tokenOf(message: MailMessage): string {
  const match = message.text.match(/reset-password\?token=([A-Za-z0-9_-]+)/);
  if (!match?.[1]) throw new Error('el mail no tiene link de recuperación');
  return match[1];
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

async function resetRows() {
  const result = await getDb().execute<{ user_id: string; token_hash: string; expires_at: Date }>(
    sql`select user_id, token_hash, expires_at from password_reset_tokens`,
  );
  return result.rows;
}

async function passwordHashOf(userId: string): Promise<string | null> {
  const [row] = await getDb().select().from(users).where(eq(users.id, userId));
  return row!.passwordHash;
}

async function emailVerified(userId: string): Promise<boolean> {
  const [row] = await getDb().select().from(users).where(eq(users.id, userId));
  return row!.emailVerified;
}

const forgot = (app: App, email: unknown = validRegistration.email) =>
  request(app).post('/api/v1/auth/forgot-password').send({ email });

const reset = (app: App, body: unknown) =>
  request(app)
    .post('/api/v1/auth/reset-password')
    .send(body as object);

const login = (app: App, password: string, email = validRegistration.email) =>
  request(app).post('/api/v1/auth/login').send({ email, password });

const advance = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));

/** Registra sin el helper: la cuenta queda sin verificar, como en producción. */
async function registered(app: App, overrides: Partial<typeof validRegistration> = {}) {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ ...validRegistration, ...overrides });
  const { data } = authResponseSchema.parse(res.body);
  return { res, userId: data.user.id, refreshCookie: cookieValue(refreshCookieFrom(res)!) };
}

/** Pide el link y devuelve el token del mail. */
async function requestToken(app: App, sent: MailMessage[]): Promise<string> {
  const before = sent.length;
  expect((await forgot(app)).status).toBe(202);
  expect(sent).toHaveLength(before + 1);
  return tokenOf(sent[before]!);
}

beforeEach(resetDb);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
afterAll(closeDb);

describe('POST /api/v1/auth/forgot-password', () => {
  it('dos pedidos simultáneos mandan un solo mail y su link funciona', async () => {
    const sent: MailMessage[] = [];
    const slowMailer = async (message: MailMessage) => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      sent.push(message);
    };
    const app = createApp({ mailer: slowMailer });
    await registered(app);
    sent.length = 0;
    const [a, b] = await Promise.all([forgot(app), forgot(app)]);
    expect([a.status, b.status]).toEqual([202, 202]);
    expect(sent).toHaveLength(1);
    const res = await reset(app, { token: tokenOf(sent[0]!), password: NEW_PASSWORD });
    expect(res.status).toBe(200);
  });

  it('6 pedidos concurrentes de cuentas distintas con mailer lento no agotan ni bloquean el pool (SEC-03)', async () => {
    const sent: MailMessage[] = [];
    const slowMailer: Mailer = async (message) => {
      await new Promise((resolve) => setTimeout(resolve, 150));
      sent.push(message);
    };
    const app = createApp({ mailer: slowMailer, authRateLimitMax: 20 });
    const emails = Array.from({ length: 6 }, (_, i) => `pool-${i}@example.com`);
    for (const email of emails) await registered(app, { email });
    sent.length = 0;

    const results = await Promise.all(emails.map((email) => forgot(app, email)));
    expect(results.map((r) => r.status)).toEqual(emails.map(() => 202));
    expect(sent).toHaveLength(emails.length);
  });

  it('cuenta existente → 202 con el mensaje de siempre y mail con el link que vence en 30 minutos', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { userId } = await registered(app);
    sent.length = 0;
    const before = Date.now();
    const res = await forgot(app);
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ data: { message: GENERIC_MESSAGE } });

    expect(sent).toHaveLength(1);
    const mail = sent[0]!;
    expect(mail.to).toBe('ana@example.com');
    expect(mail.subject).toBe('Restablecé tu contraseña en Modular Hub');
    const token = tokenOf(mail);
    const link = `${getEnv().APP_URL}/reset-password?token=${token}`;
    expect(mail.text).toContain(link);
    expect(mail.html).toContain(link);
    expect(mail.text).toContain('30 minutos');
    expect(mail.html).toContain('30 minutos');
    expect(mail.text).toContain('ignorá este mail');
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);

    const rows = await resetRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.user_id).toBe(userId);
    expect(rows[0]!.token_hash).toBe(sha256(token));
    const expiresAt = new Date(rows[0]!.expires_at).getTime();
    expect(expiresAt).toBeGreaterThanOrEqual(before + 30 * 60 * 1000 - 1000);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + 30 * 60 * 1000 + 1000);
  });

  it('el nombre del usuario se escapa en el HTML del mail', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app, { name: '<b>Ana</b>' });
    sent.length = 0;
    await forgot(app);
    expect(sent[0]!.html).not.toContain('<b>Ana</b>');
    expect(sent[0]!.html).toContain('&lt;b&gt;Ana&lt;/b&gt;');
  });

  it('email desconocido → la misma respuesta 202, sin mail ni token', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    sent.length = 0;
    const known = await forgot(app);
    const unknown = await forgot(app, 'nadie@example.com');
    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual(known.body);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe('ana@example.com');
    expect(await resetRows()).toHaveLength(1);
  });

  it('cuenta sin verificar → también recibe el mail', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { userId } = await registered(app);
    expect(await emailVerified(userId)).toBe(false);
    sent.length = 0;
    expect((await forgot(app)).status).toBe(202);
    expect(sent).toHaveLength(1);
  });

  it('cuenta solo de Google → también recibe el mail', async () => {
    const { sent, mailer } = fakeMailer();
    const googleVerifier: GoogleVerifier = async () => ({
      googleId: 'g-1',
      email: 'gus@example.com',
      name: 'Gus',
    });
    const app = createApp({ mailer, googleVerifier });
    await request(app).post('/api/v1/auth/google').send({ idToken: 'token' });
    const res = await forgot(app, 'gus@example.com');
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ data: { message: GENERIC_MESSAGE } });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe('gus@example.com');
  });

  it('email inválido → 400 VALIDATION_ERROR sin enviar nada', async () => {
    const { sent, mailer } = fakeMailer();
    const res = await forgot(createApp({ mailer }), 'no-es-email');
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect(sent).toHaveLength(0);
  });

  it('no requiere access token', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    sent.length = 0;
    const res = await forgot(app).set('Authorization', 'Bearer basura');
    expect(res.status).toBe(202);
    expect(sent).toHaveLength(1);
  });

  it('un pedido nuevo invalida el link anterior y deja un solo token', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    const first = await requestToken(app, sent);
    advance(61_000);
    const second = await requestToken(app, sent);
    expect(second).not.toBe(first);
    const rows = await resetRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash).toBe(sha256(second));
    const old = await reset(app, { token: first, password: NEW_PASSWORD });
    expect(old.status).toBe(400);
    expect((await reset(app, { token: second, password: NEW_PASSWORD })).status).toBe(200);
  });

  it('guarda el token nuevo antes de enviar y borra los anteriores solo después de un envío exitoso', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { sent, mailer: base } = fakeMailer();
    const during: string[][] = [];
    let spying = false;
    const mailer: Mailer = async (message) => {
      if (spying) {
        during.push((await resetRows()).map((row) => row.token_hash));
        expect(tokenOf(message)).toBeTruthy();
      }
      await base(message);
    };
    const app = createApp({ mailer });
    await registered(app);
    const first = await requestToken(app, sent);
    advance(61_000);
    spying = true;
    const second = await requestToken(app, sent);
    expect(during).toHaveLength(1);
    expect([...during[0]!].sort()).toEqual([sha256(first), sha256(second)].sort());
    expect((await resetRows()).map((row) => row.token_hash)).toEqual([sha256(second)]);
    expect((await reset(app, { token: first, password: NEW_PASSWORD })).status).toBe(400);
    expect((await reset(app, { token: second, password: NEW_PASSWORD })).status).toBe(200);
  });

  describe('límites por cuenta (60 s y 5 por hora): siempre 202, sin avisar', () => {
    it('un segundo pedido dentro de los 60 s responde 202 igual, sin mail y con el token intacto', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const { sent, mailer } = fakeMailer();
      const app = createApp({ mailer });
      await registered(app);
      await requestToken(app, sent);
      const before = await resetRows();
      advance(30_000);
      const res = await forgot(app);
      expect(res.status).toBe(202);
      expect(res.body).toEqual({ data: { message: GENERIC_MESSAGE } });
      expect(res.headers['retry-after']).toBeUndefined();
      expect(sent).toHaveLength(2); // registro + primer pedido
      expect(await resetRows()).toEqual(before);
      advance(31_000);
      await requestToken(app, sent);
      expect(sent).toHaveLength(3);
    });

    it('el sexto pedido dentro de una hora responde 202 sin enviar', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const { sent, mailer } = fakeMailer();
      const app = createApp({ mailer });
      await registered(app);
      sent.length = 0;
      for (let i = 0; i < 5; i++) {
        advance(61_000);
        expect((await forgot(app)).status).toBe(202);
      }
      expect(sent).toHaveLength(5);
      advance(61_000);
      const res = await forgot(app);
      expect(res.status).toBe(202);
      expect(res.body).toEqual({ data: { message: GENERIC_MESSAGE } });
      expect(sent).toHaveLength(5);
    });

    it('el tope es por cuenta: otra cuenta sigue recibiendo', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const { sent, mailer } = fakeMailer();
      const app = createApp({ mailer });
      await registered(app);
      await registered(app, { email: 'bea@example.com' });
      sent.length = 0;
      for (let i = 0; i < 6; i++) {
        advance(61_000);
        await forgot(app);
      }
      expect(sent).toHaveLength(5);
      advance(61_000);
      await forgot(app, 'bea@example.com');
      expect(sent).toHaveLength(6);
      expect(sent[5]!.to).toBe('bea@example.com');
    });

    it('un email desconocido no consume ningún cupo por cuenta', async () => {
      const app = createApp({ mailer: fakeMailer().mailer });
      for (let i = 0; i < 3; i++) await forgot(app, 'nadie@example.com');
      expect(
        await getDb().execute(sql`select key from rate_limits where key like 'auth:forgot-user%'`),
      ).toMatchObject({ rowCount: 0 });
    });
  });

  describe('si el envío falla', () => {
    function flakyMailer() {
      const sent: MailMessage[] = [];
      const state = { failing: false };
      const mailer: Mailer = async (message) => {
        if (state.failing) throw new MailerError('Resend respondió 500');
        sent.push(message);
      };
      return { sent, state, mailer };
    }

    it('responde el mismo 202, loguea sin el token, no guarda token ni gasta cupo', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { sent, state, mailer } = flakyMailer();
      const app = createApp({ mailer });
      const { userId } = await registered(app);
      sent.length = 0;
      advance(61_000);
      state.failing = true;
      for (let i = 0; i < 6; i++) {
        const res = await forgot(app);
        expect(res.status).toBe(202);
        expect(res.body).toEqual({ data: { message: GENERIC_MESSAGE } });
      }
      expect(await resetRows()).toHaveLength(0);
      expect(error).toHaveBeenCalledTimes(6);
      expect(JSON.parse(String(error.mock.calls[0]![0]))).toEqual({
        event: 'auth.password_reset.send_failed',
        userId,
        reason: 'Resend respondió 500',
      });

      // Con Resend de vuelta, los cinco pedidos por hora siguen disponibles.
      state.failing = false;
      for (let i = 0; i < 5; i++) {
        await forgot(app);
        advance(61_000);
      }
      expect(sent).toHaveLength(5);
    });

    it('el token nuevo queda inutilizable (400 INVALID_TOKEN) y el link anterior sigue sirviendo', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { sent, state, mailer: base } = flakyMailer();
      const attempted: MailMessage[] = [];
      const mailer: Mailer = async (message) => {
        attempted.push(message);
        await base(message);
      };
      const app = createApp({ mailer });
      await registered(app);
      sent.length = 0;
      const oldToken = await requestToken(app, sent);
      advance(61_000);
      state.failing = true;
      expect((await forgot(app)).status).toBe(202);
      const lostToken = tokenOf(attempted.at(-1)!);
      expect(lostToken).not.toBe(oldToken);
      expect((await resetRows()).map((row) => row.token_hash)).toEqual([sha256(oldToken)]);
      const res = await reset(app, { token: lostToken, password: NEW_PASSWORD });
      expect(res.status).toBe(400);
      expect(apiErrorSchema.parse(res.body).error).toMatchObject(INVALID_TOKEN);
      expect((await reset(app, { token: oldToken, password: NEW_PASSWORD })).status).toBe(200);
    });

    it('no deja el link anterior inutilizado', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const { sent, state, mailer } = flakyMailer();
      const app = createApp({ mailer });
      await registered(app);
      sent.length = 0;
      const token = await requestToken(app, sent);
      advance(61_000);
      state.failing = true;
      expect((await forgot(app)).status).toBe(202);
      expect((await reset(app, { token, password: NEW_PASSWORD })).status).toBe(200);
    });
  });

  it('sin mailer configurado → el mismo 202, un aviso sin datos y ningún token', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const app = createApp();
    const { userId } = await registered(app);
    const res = await forgot(app);
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ data: { message: GENERIC_MESSAGE } });
    expect(await resetRows()).toHaveLength(0);
    expect(warn.mock.calls.map(([line]) => JSON.parse(String(line)))).toEqual([
      { event: 'auth.password_reset.mailer_missing', userId },
    ]);
  });
});

describe('forgot-password no revela la cuenta por headers', () => {
  it('mismos headers de rate limit para un email inexistente y para una cuenta existente (pedidos 1 a 6)', async () => {
    const { mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    const limitHeaders = (res: request.Response) =>
      Object.keys(res.headers)
        .filter((h) => /^(ratelimit|retry-after)/.test(h))
        .sort();
    const unknown = await forgot(app, 'nadie@example.com');
    const baseline = limitHeaders(unknown);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      for (let i = 0; i < 6; i++) {
        advance(61_000);
        const res = await forgot(app);
        expect(res.status).toBe(202);
        expect(limitHeaders(res)).toEqual(baseline);
        // La política la fija solo el límite por IP: el tope por cuenta no agrega la suya.
        expect(res.headers['ratelimit-policy']).toBe(unknown.headers['ratelimit-policy']);
      }
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('rate limit de forgot-password por IP', () => {
  it('al excederlo → 429 RATE_LIMITED sin enviar', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer, authRateLimitMax: 1 });
    await registered(app);
    sent.length = 0;
    expect((await forgot(app)).status).toBe(202);
    const res = await forgot(app, 'otro@example.com');
    expect(res.status).toBe(429);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('RATE_LIMITED');
    expect(sent).toHaveLength(1);
  });

  it('si falla solo el contador por cuenta → el mismo 202 que un email desconocido, sin enviar y con el log', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    sent.length = 0;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const real = getDb().execute.bind(getDb());
    vi.spyOn(getDb(), 'execute').mockImplementation(((query: Parameters<typeof real>[0]) =>
      JSON.stringify(query).includes('forgot-user')
        ? Promise.reject(new Error('db caída con ana@example.com'))
        : real(query)) as never);
    const known = await forgot(app);
    const unknown = await forgot(app, 'nadie@example.com');
    expect(known.status).toBe(202);
    expect(known.status).toBe(unknown.status);
    expect(known.body).toEqual(unknown.body);
    expect(known.body).toEqual({ data: { message: GENERIC_MESSAGE } });
    expect(sent).toHaveLength(0);
    expect(await resetRows()).toHaveLength(0);
    expect(warn.mock.calls.map(([line]) => JSON.parse(String(line)))).toEqual([
      { event: 'auth.rate_limit.store_error', name: 'forgot-user' },
    ]);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('ana@example.com');
  });

  it('si falla la consulta de la espera → el mismo 202 que un email desconocido, sin enviar ni guardar nada', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    sent.length = 0;
    const unknown = await forgot(app, 'nadie@example.com');
    const db = getDb();
    const realSelect = db.select.bind(db);
    let calls = 0;
    // La primera consulta (buscar la cuenta) sigue; la siguiente (la espera) falla.
    vi.spyOn(db, 'select').mockImplementation(((...args: unknown[]) => {
      if (++calls > 1) throw new Error('db caída con ana@example.com');
      return (realSelect as (...a: unknown[]) => unknown)(...args);
    }) as never);
    const known = await forgot(app);
    expect(calls).toBeGreaterThan(1);
    expect(known.status).toBe(202);
    expect(known.body).toEqual(unknown.body);
    expect(sent).toHaveLength(0);
    expect(await resetRows()).toHaveLength(0);
  });

  it('si falla la base del limitador por IP → 503 sin mandar el mail y con el log sin datos personales', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    sent.length = 0;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(getDb(), 'execute').mockRejectedValue(new Error('db caída con ana@example.com'));
    const res = await forgot(app);
    expect(res.status).toBe(503);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      message: 'No se pudo procesar el pedido. Probá de nuevo en unos minutos.',
    });
    expect(sent).toHaveLength(0);
    expect(warn.mock.calls.map(([line]) => JSON.parse(String(line)))).toEqual([
      { event: 'auth.rate_limit.store_error', name: 'forgot' },
    ]);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('ana@example.com');
  });
});

describe('POST /api/v1/auth/reset-password', () => {
  it('token válido → 200 con el mensaje, sin abrir sesión, y la contraseña nueva reemplaza a la vieja', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    const token = await requestToken(app, sent);
    const res = await reset(app, { token, password: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { message: RESET_DONE } });
    expect(refreshCookieFrom(res)).toBeUndefined();
    expect(await resetRows()).toHaveLength(0);

    expect((await login(app, validRegistration.password)).status).toBe(401);
    const ok = await login(app, NEW_PASSWORD);
    expect(ok.status).toBe(200);
  });

  it('no requiere access token', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    const token = await requestToken(app, sent);
    const res = await request(app)
      .post('/api/v1/auth/reset-password')
      .set('Authorization', 'Bearer basura')
      .send({ token, password: NEW_PASSWORD });
    expect(res.status).toBe(200);
  });

  it('cierra todas las sesiones del usuario', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { refreshCookie } = await registered(app);
    const second = cookieValue(refreshCookieFrom(await login(app, validRegistration.password))!);
    const token = await requestToken(app, sent);
    expect((await reset(app, { token, password: NEW_PASSWORD })).status).toBe(200);
    for (const cookie of [refreshCookie, second]) {
      const res = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', `refresh_token=${cookie}`);
      expect(res.status).toBe(401);
    }
    const count = await getDb().execute(sql`select 1 from refresh_tokens`);
    expect(count.rowCount).toBe(0);
  });

  it('no toca las sesiones de otro usuario', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    const other = await registered(app, { email: 'bea@example.com' });
    const token = await requestToken(app, sent);
    await reset(app, { token, password: NEW_PASSWORD });
    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${other.refreshCookie}`);
    expect(res.status).toBe(200);
  });

  it('verifica el email y borra los tokens de verificación pendientes', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { userId } = await registered(app);
    expect(await emailVerified(userId)).toBe(false);
    expect((await getDb().execute(sql`select 1 from email_verification_tokens`)).rowCount).toBe(1);
    const token = await requestToken(app, sent);
    await reset(app, { token, password: NEW_PASSWORD });
    expect(await emailVerified(userId)).toBe(true);
    expect((await getDb().execute(sql`select 1 from email_verification_tokens`)).rowCount).toBe(0);
    const session = authResponseSchema.parse((await login(app, NEW_PASSWORD)).body);
    expect(session.data.user.emailVerified).toBe(true);
  });

  it('una cuenta solo de Google crea su contraseña y puede entrar con ella', async () => {
    const { sent, mailer } = fakeMailer();
    const googleVerifier: GoogleVerifier = async () => ({
      googleId: 'g-1',
      email: 'gus@example.com',
      name: 'Gus',
    });
    const app = createApp({ mailer, googleVerifier });
    const created = await request(app).post('/api/v1/auth/google').send({ idToken: 'token' });
    const userId = authResponseSchema.parse(created.body).data.user.id;
    expect(await passwordHashOf(userId)).toBeNull();
    expect((await login(app, NEW_PASSWORD, 'gus@example.com')).status).toBe(401);

    await forgot(app, 'gus@example.com');
    const res = await reset(app, { token: tokenOf(sent[0]!), password: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect(await passwordHashOf(userId)).not.toBeNull();
    expect((await login(app, NEW_PASSWORD, 'gus@example.com')).status).toBe(200);
    // Google sigue funcionando.
    expect((await request(app).post('/api/v1/auth/google').send({ idToken: 'token' })).status).toBe(
      200,
    );
  });

  it('token ya usado → 400 INVALID_TOKEN', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    const token = await requestToken(app, sent);
    expect((await reset(app, { token, password: NEW_PASSWORD })).status).toBe(200);
    const res = await reset(app, { token, password: 'otra-clave-789' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject(INVALID_TOKEN);
    expect((await login(app, NEW_PASSWORD)).status).toBe(200);
    expect((await login(app, 'otra-clave-789')).status).toBe(401);
  });

  it('token desconocido → 400 INVALID_TOKEN sin cambiar nada ni correr bcrypt (MED-05)', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { userId } = await registered(app);
    await requestToken(app, sent);
    const hashSpy = vi.spyOn(passwordModule, 'hashPassword');
    const hashBefore = await passwordHashOf(userId);
    const tokensBefore = await resetRows();
    const res = await reset(app, { token: 'no-existe', password: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject(INVALID_TOKEN);
    expect(hashSpy).not.toHaveBeenCalled();
    expect(await passwordHashOf(userId)).toBe(hashBefore);
    expect(await emailVerified(userId)).toBe(false);
    expect(await resetRows()).toEqual(tokensBefore);
    expect((await login(app, validRegistration.password)).status).toBe(200);
  });

  it('token vencido → 400 INVALID_TOKEN, sin cambiar la contraseña, el email ni las sesiones', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { userId, refreshCookie } = await registered(app);
    const token = await requestToken(app, sent);
    await getDb().execute(
      sql`update password_reset_tokens set expires_at = now() - interval '1 second'`,
    );
    const hashBefore = await passwordHashOf(userId);
    const tokensBefore = await resetRows();
    const res = await reset(app, { token, password: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject(INVALID_TOKEN);
    expect(await passwordHashOf(userId)).toBe(hashBefore);
    expect(await emailVerified(userId)).toBe(false);
    expect(await resetRows()).toEqual(tokensBefore);
    const refreshed = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${refreshCookie}`);
    expect(refreshed.status).toBe(200);
  });

  it('dos pedidos simultáneos con el mismo token: solo uno gana', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    const token = await requestToken(app, sent);
    const [a, b] = await Promise.all([
      reset(app, { token, password: NEW_PASSWORD }),
      reset(app, { token, password: 'otra-clave-789' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 400]);
  });

  it('contraseña fuera de las reglas → 400 VALIDATION_ERROR y el token sigue sirviendo', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    const token = await requestToken(app, sent);
    for (const password of ['corta', 'a'.repeat(73)]) {
      const res = await reset(app, { token, password });
      expect(res.status).toBe(400);
      expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    }
    expect(await resetRows()).toHaveLength(1);
    expect((await reset(app, { token, password: NEW_PASSWORD })).status).toBe(200);
  });

  it('sin token → 400 VALIDATION_ERROR', async () => {
    const res = await reset(createApp(), { password: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('tiene su propio límite por IP (429)', async () => {
    const app = createApp({ authRateLimitMax: 1 });
    expect((await reset(app, { token: 'x', password: NEW_PASSWORD })).status).toBe(400);
    const res = await reset(app, { token: 'x', password: NEW_PASSWORD });
    expect(res.status).toBe(429);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('RATE_LIMITED');
  });

  it('si falla la base del limitador el cambio de contraseña sigue funcionando', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    const token = await requestToken(app, sent);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const real = getDb().execute.bind(getDb());
    // Solo falla el limitador (insert en rate_limits); el resto sigue real.
    vi.spyOn(getDb(), 'execute').mockImplementation(((query: Parameters<typeof real>[0]) =>
      JSON.stringify(query).includes('rate_limits')
        ? Promise.reject(new Error('db caída'))
        : real(query)) as never);
    const res = await reset(app, { token, password: NEW_PASSWORD });
    expect(res.status).toBe(200);
  });
});
