import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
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

const INVALID_TOKEN = {
  code: 'INVALID_TOKEN',
  message: 'El link de verificación no es válido o venció. Pedí uno nuevo.',
};
const NOT_VERIFIED = { code: 'EMAIL_NOT_VERIFIED', message: 'Verificá tu email para continuar.' };

function fakeMailer() {
  const sent: MailMessage[] = [];
  const mailer: Mailer = async (message) => {
    sent.push(message);
  };
  return { sent, mailer };
}

const linkPrefix = () => `${getEnv().APP_URL}/verify-email?token=`;

function tokenOf(message: MailMessage): string {
  const match = message.text.match(/verify-email\?token=([A-Za-z0-9_-]+)/);
  if (!match?.[1]) throw new Error('el mail no tiene link de verificación');
  return match[1];
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

async function tokenRows() {
  const result = await getDb().execute<{ user_id: string; token_hash: string; expires_at: Date }>(
    sql`select user_id, token_hash, expires_at from email_verification_tokens`,
  );
  return result.rows;
}

async function isVerified(userId: string): Promise<boolean> {
  const [row] = await getDb().select().from(users).where(eq(users.id, userId));
  return row!.emailVerified;
}

const signUp = (app: ReturnType<typeof createApp>) =>
  request(app).post('/api/v1/auth/register').send(validRegistration);

const verify = (app: ReturnType<typeof createApp>, body: unknown) =>
  request(app)
    .post('/api/v1/auth/verify-email')
    .send(body as object);

const resend = (app: ReturnType<typeof createApp>, accessToken?: string) => {
  const req = request(app).post('/api/v1/auth/resend-verification');
  return accessToken ? req.set('Authorization', `Bearer ${accessToken}`) : req;
};

const advance = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));

async function registered(app: ReturnType<typeof createApp>) {
  const res = await signUp(app);
  const { data } = authResponseSchema.parse(res.body);
  return { res, userId: data.user.id, accessToken: data.accessToken };
}

beforeEach(resetDb);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
afterAll(closeDb);

describe('registro con contraseña y mail de verificación', () => {
  it('devuelve emailVerified false y envía un mail con el link a APP_URL/verify-email?token=', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { res, userId } = await registered(app);
    expect(res.status).toBe(201);
    expect(authResponseSchema.parse(res.body).data.user.emailVerified).toBe(false);
    expect(await isVerified(userId)).toBe(false);

    expect(sent).toHaveLength(1);
    const mail = sent[0]!;
    expect(mail.to).toBe('ana@example.com');
    expect(mail.subject.length).toBeGreaterThan(0);
    const token = tokenOf(mail);
    expect(mail.text).toContain(`${linkPrefix()}${token}`);
    expect(mail.html).toContain(`${linkPrefix()}${token}`);
    expect(mail.text).toContain('1 hora');
    expect(mail.html).toContain('1 hora');
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);

    // Solo se guarda el hash del token, atado al usuario.
    const rows = await tokenRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.user_id).toBe(userId);
    expect(rows[0]!.token_hash).toBe(sha256(token));
    expect(rows[0]!.token_hash).not.toBe(token);
  });

  it('el link vence a la hora', async () => {
    const app = createApp({ mailer: fakeMailer().mailer });
    const before = Date.now();
    await registered(app);
    const expiresAt = new Date((await tokenRows())[0]!.expires_at).getTime();
    expect(expiresAt).toBeGreaterThanOrEqual(before + 60 * 60 * 1000 - 1000);
    expect(expiresAt).toBeLessThanOrEqual(Date.now() + 60 * 60 * 1000 + 1000);
  });

  it('el nombre del usuario se escapa en el HTML del mail', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await request(app)
      .post('/api/v1/auth/register')
      .send({ ...validRegistration, name: '<b>Ana</b>' });
    expect(sent[0]!.html).not.toContain('<b>Ana</b>');
    expect(sent[0]!.html).toContain('&lt;b&gt;Ana&lt;/b&gt;');
  });

  it('si falla el envío, el registro igual responde 201 y loguea el error sin el token', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const attempts: MailMessage[] = [];
    const failing: Mailer = async (message) => {
      attempts.push(message);
      // Un error que arrastra el contenido del mail no debe filtrarse al log.
      throw new Error(`fallo enviando: ${message.text}`);
    };
    const app = createApp({ mailer: failing });
    const { res, userId } = await registered(app);
    expect(res.status).toBe(201);
    expect(await getDb().select().from(users)).toHaveLength(1);
    expect(await isVerified(userId)).toBe(false);

    expect(attempts).toHaveLength(1);
    const token = tokenOf(attempts[0]!);
    expect(error).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(error.mock.calls[0]![0]))).toEqual({
      event: 'auth.verification.send_failed',
      userId,
      reason: 'Error',
    });
    const logged = [error, warn, info, log]
      .flatMap((spy) => spy.mock.calls.flat())
      .map((arg) => (typeof arg === 'string' ? arg : (JSON.stringify(arg) ?? String(arg))))
      .join(' ');
    expect(logged).toContain(userId);
    expect(logged).not.toContain(token);
    expect(logged).not.toContain(sha256(token));
  });

  it('una cuenta nueva de Google queda verificada, no recibe mail y usa las rutas privadas', async () => {
    const { sent, mailer } = fakeMailer();
    const googleVerifier: GoogleVerifier = async () => ({
      googleId: 'g-nuevo',
      email: 'nuevo@example.com',
      name: 'Nuevo',
    });
    const app = createApp({ mailer, googleVerifier });
    const res = await request(app).post('/api/v1/auth/google').send({ idToken: 'token' });
    expect(res.status).toBe(201);
    const { data } = authResponseSchema.parse(res.body);
    expect(data.user.emailVerified).toBe(true);
    expect(sent).toHaveLength(0);
    expect(await tokenRows()).toHaveLength(0);
    const me = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${data.accessToken}`);
    expect(me.status).toBe(200);
  });
});

describe('acceso de un usuario sin verificar', () => {
  const privateRoutes: readonly (readonly ['get' | 'post' | 'patch' | 'delete', string, object?])[] =
    [
      ['get', '/api/v1/users/me'],
      ['patch', '/api/v1/users/me', { name: 'Otro' }],
      ['post', '/api/v1/users/me/avatar'],
      ['get', '/api/v1/expenses/categories'],
      ['post', '/api/v1/expenses/transactions', { type: 'expense', amount: '10' }],
      ['get', '/api/v1/habits'],
      ['post', '/api/v1/habits', { name: 'Leer' }],
      ['get', '/api/v1/reminders'],
      ['post', '/api/v1/reminders', { title: 'Test' }],
      ['get', '/api/v1/exchange-rates?from=USD&to=ARS&type=oficial'],
      ['get', '/api/v1/notifications/preferences'],
      ['patch', '/api/v1/notifications/preferences', { enabled: false }],
      ['post', '/api/v1/notifications/subscriptions', {}],
      ['delete', '/api/v1/notifications/subscriptions', { endpoint: 'https://fcm.googleapis.com/x' }],
      ['post', '/api/v1/notifications/test'],
    ];

  it('las rutas privadas (lectura y escritura, incluidas notificaciones) responden 403 EMAIL_NOT_VERIFIED', async () => {
    const app = createApp({
      mailer: fakeMailer().mailer,
      pushSender: { publicKey: 'BKey', send: async () => {} },
      avatarUploader: async () => 'https://res.cloudinary.com/demo/x.webp',
    });
    const { accessToken } = await registered(app);
    for (const [method, route, body] of privateRoutes) {
      const req = request(app)[method](route).set('Authorization', `Bearer ${accessToken}`);
      const res = body ? await req.send(body) : await req;
      expect(res.status, `${method.toUpperCase()} ${route}`).toBe(403);
      expect(apiErrorSchema.parse(res.body).error, `${method.toUpperCase()} ${route}`).toMatchObject(
        NOT_VERIFIED,
      );
    }
  });

  it('las rutas privadas sin token siguen respondiendo 401', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/users/me');
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
  });

  it('puede iniciar sesión y refrescarla: /auth no está bloqueado', async () => {
    const app = createApp({ mailer: fakeMailer().mailer });
    await registered(app);
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: validRegistration.email, password: validRegistration.password });
    expect(login.status).toBe(200);
    expect(authResponseSchema.parse(login.body).data.user.emailVerified).toBe(false);

    const cookie = cookieValue(refreshCookieFrom(login)!);
    const refreshed = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${cookie}`);
    expect(refreshed.status).toBe(200);
    expect(authResponseSchema.parse(refreshed.body).data.user.emailVerified).toBe(false);
  });
});

describe('POST /api/v1/auth/verify-email', () => {
  it('token válido → 200, marca el email verificado, borra el token y habilita las rutas privadas', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { userId, accessToken } = await registered(app);
    const res = await verify(app, { token: tokenOf(sent[0]!) });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { emailVerified: true } });
    expect(await isVerified(userId)).toBe(true);
    expect(await tokenRows()).toHaveLength(0);

    const me = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.emailVerified).toBe(true);
  });

  it('no requiere access token', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    const res = await request(app)
      .post('/api/v1/auth/verify-email')
      .set('Authorization', 'Bearer basura')
      .send({ token: tokenOf(sent[0]!) });
    expect(res.status).toBe(200);
  });

  it('token desconocido → 400 INVALID_TOKEN sin cambiar nada', async () => {
    const app = createApp({ mailer: fakeMailer().mailer });
    const { userId } = await registered(app);
    const before = await tokenRows();
    const res = await verify(app, { token: 'no-existe' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject(INVALID_TOKEN);
    expect(await isVerified(userId)).toBe(false);
    expect(await tokenRows()).toEqual(before);
  });

  it('token ya usado → 400 INVALID_TOKEN', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    const token = tokenOf(sent[0]!);
    expect((await verify(app, { token })).status).toBe(200);
    const res = await verify(app, { token });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject(INVALID_TOKEN);
  });

  it('dos verificaciones simultáneas del mismo token: solo una gana', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    await registered(app);
    const token = tokenOf(sent[0]!);
    const [a, b] = await Promise.all([verify(app, { token }), verify(app, { token })]);
    expect([a.status, b.status].sort()).toEqual([200, 400]);
  });

  it('token vencido → 400 INVALID_TOKEN y el usuario sigue sin verificar', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { userId, accessToken } = await registered(app);
    await getDb().execute(
      sql`update email_verification_tokens set expires_at = now() - interval '1 second'`,
    );
    const before = await tokenRows();
    const res = await verify(app, { token: tokenOf(sent[0]!) });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject(INVALID_TOKEN);
    expect(await isVerified(userId)).toBe(false);
    expect(await tokenRows()).toEqual(before);
    const me = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(me.status).toBe(403);
  });

  it('sin token → 400 VALIDATION_ERROR', async () => {
    const res = await verify(createApp(), {});
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/v1/auth/resend-verification', () => {
  it('emite un token nuevo, envía el mail, responde 204 e invalida el anterior', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { userId, accessToken } = await registered(app);
    // Pasado el cooldown de 60 s tras el registro (S1).
    vi.useFakeTimers({ toFake: ['Date'] });
    advance(61_000);
    const res = await resend(app, accessToken);
    vi.useRealTimers();
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(sent).toHaveLength(2);
    expect(sent[1]!.to).toBe('ana@example.com');
    const [oldToken, newToken] = sent.map(tokenOf);
    expect(newToken).not.toBe(oldToken);
    const rows = await tokenRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash).toBe(sha256(newToken!));

    const old = await verify(app, { token: oldToken });
    expect(old.status).toBe(400);
    expect(apiErrorSchema.parse(old.body).error).toMatchObject(INVALID_TOKEN);
    expect(await isVerified(userId)).toBe(false);
    expect((await verify(app, { token: newToken })).status).toBe(200);
    expect(await isVerified(userId)).toBe(true);
  });

  it('dos reenvíos simultáneos: un solo mail, un 204, un 429 y un único token válido', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { sent, mailer: base } = fakeMailer();
    const mailer: Mailer = async (message) => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      await base(message);
    };
    const app = createApp({ mailer });
    const { accessToken } = await registered(app);
    advance(61_000);
    sent.length = 0;
    const results = await Promise.all([resend(app, accessToken), resend(app, accessToken)]);
    const statuses = results.map((res) => res.status).sort();
    expect(statuses).toEqual([204, 429]);
    const limited = results.find((res) => res.status === 429)!;
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect(sent).toHaveLength(1);
    const rows = await tokenRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token_hash).toBe(sha256(tokenOf(sent[0]!)));
  });

  describe('si el envío falla (Resend caído)', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    function flakyMailer() {
      const sent: MailMessage[] = [];
      const state = { failing: false };
      const mailer: Mailer = async (message) => {
        if (state.failing) throw new MailerError('Resend respondió 500');
        sent.push(message);
      };
      return { sent, state, mailer };
    }

    it('responde 502 UPSTREAM_ERROR y deja el link anterior válido, sin reiniciar la espera ni gastar cupo', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.useFakeTimers({ toFake: ['Date'] });
      const { sent, state, mailer } = flakyMailer();
      const app = createApp({ mailer });
      const { userId, accessToken } = await registered(app);
      const before = await tokenRows();
      advance(61_000);

      state.failing = true;
      // Cinco fallos seguidos: sin espera nueva y sin gastar los 5 reenvíos por hora.
      for (let i = 0; i < 5; i++) {
        const res = await resend(app, accessToken);
        expect(res.status).toBe(502);
        expect(apiErrorSchema.parse(res.body).error).toMatchObject({
          code: 'UPSTREAM_ERROR',
          message: 'No se pudo enviar el email. Probá de nuevo.',
        });
      }
      expect(await tokenRows()).toEqual(before);
      expect(error).toHaveBeenCalledTimes(5);
      expect(JSON.parse(String(error.mock.calls[0]![0]))).toEqual({
        event: 'auth.verification.send_failed',
        userId,
        reason: 'Resend respondió 500',
      });

      // Con Resend de vuelta: se puede reenviar enseguida (la espera sigue contando desde el registro)
      // y los cinco reenvíos por hora siguen disponibles.
      state.failing = false;
      for (let i = 0; i < 5; i++) {
        expect((await resend(app, accessToken)).status).toBe(204);
        advance(61_000);
      }
      expect((await resend(app, accessToken)).status).toBe(429);
      expect(sent).toHaveLength(6);
    });

    it('el link anterior sigue sirviendo después del 502', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.useFakeTimers({ toFake: ['Date'] });
      const { sent, state, mailer } = flakyMailer();
      const app = createApp({ mailer });
      const { userId, accessToken } = await registered(app);
      advance(61_000);
      state.failing = true;
      expect((await resend(app, accessToken)).status).toBe(502);
      expect((await verify(app, { token: tokenOf(sent[0]!) })).status).toBe(200);
      expect(await isVerified(userId)).toBe(true);
    });

    it('persiste el token de verificación ANTES de llamar a Resend y borra el anterior al terminar (MED-05)', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      const { sent, mailer: base } = fakeMailer();
      const during: string[][] = [];
      let spying = false;
      const mailer: Mailer = async (message) => {
        if (spying) {
          during.push((await tokenRows()).map((row) => row.token_hash));
        }
        await base(message);
      };
      const app = createApp({ mailer });
      const { accessToken } = await registered(app);
      const first = tokenOf(sent[0]!);
      advance(61_000);
      spying = true;
      expect((await resend(app, accessToken)).status).toBe(204);
      const second = tokenOf(sent[1]!);
      expect(during).toHaveLength(1);
      expect([...during[0]!].sort()).toEqual([sha256(first), sha256(second)].sort());
      expect((await tokenRows()).map((row) => row.token_hash)).toEqual([sha256(second)]);
    });
  });

  it('con el email ya verificado → 204 sin enviar nada', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { accessToken } = await registered(app);
    await verify(app, { token: tokenOf(sent[0]!) });
    const res = await resend(app, accessToken);
    expect(res.status).toBe(204);
    expect(sent).toHaveLength(1);
    expect(await tokenRows()).toHaveLength(0);
  });

  it('sin access token → 401', async () => {
    const res = await resend(createApp({ mailer: fakeMailer().mailer }));
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
  });

  it('sin mailer configurado → 503 SERVICE_UNAVAILABLE sin emitir token', async () => {
    const app = createApp();
    const { accessToken } = await registered(app);
    const res = await resend(app, accessToken);
    expect(res.status).toBe(503);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      message: 'El envío de emails no está configurado.',
    });
    expect(await tokenRows()).toHaveLength(0);
  });
});

describe('límite de reenvío de verificación (60 s y 5 por hora, por usuario)', () => {
  const COOLDOWN_MESSAGE = 'Esperá un minuto antes de pedir otro email.';
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sin access token → 401 sin consumir el límite', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer, authRateLimitMax: 1 });
    const { accessToken } = await registered(app);
    for (let i = 0; i < 3; i++) expect((await resend(app)).status).toBe(401);
    expect(
      await getDb().execute(sql`select key from rate_limits where key like 'auth:resend%'`),
    ).toMatchObject({ rowCount: 0 });
    // El primer pedido autenticado todavía no pega en el límite por IP; solo el cooldown aplica.
    expect((await resend(app, accessToken)).status).toBe(429);
    expect(sent).toHaveLength(1);
  });

  it('dentro de los 60 s del registro → 429 con Retry-After, sin mail y el token anterior sigue válido', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { accessToken } = await registered(app);
    const before = await tokenRows();
    const res = await resend(app, accessToken);
    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      error: { code: 'RATE_LIMITED', message: COOLDOWN_MESSAGE, details: [] },
    });
    const retryAfter = Number(res.headers['retry-after']);
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThanOrEqual(55);
    expect(retryAfter).toBeLessThanOrEqual(60);
    expect(sent).toHaveLength(1);
    expect(await tokenRows()).toEqual(before);
    expect((await verify(app, { token: tokenOf(sent[0]!) })).status).toBe(200);
  });

  it('Retry-After baja con el tiempo y pasados los 60 s reenvía con 204', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { accessToken } = await registered(app);
    advance(40_000);
    const early = await resend(app, accessToken);
    expect(early.status).toBe(429);
    const left = Number(early.headers['retry-after']);
    expect(left).toBeGreaterThanOrEqual(19);
    expect(left).toBeLessThanOrEqual(20);
    advance(21_000);
    expect((await resend(app, accessToken)).status).toBe(204);
    expect(sent).toHaveLength(2);
    // El token nuevo reinicia el cooldown.
    expect((await resend(app, accessToken)).status).toBe(429);
  });

  it('el sexto reenvío dentro de una hora → 429 con Retry-After y sin enviar', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { accessToken } = await registered(app);
    for (let i = 0; i < 5; i++) {
      advance(61_000);
      expect((await resend(app, accessToken)).status).toBe(204);
    }
    expect(sent).toHaveLength(6);
    advance(61_000);
    const res = await resend(app, accessToken);
    expect(res.status).toBe(429);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject({
      code: 'RATE_LIMITED',
      message: 'Pediste demasiados emails. Probá de nuevo más tarde.',
    });
    const retryAfter = Number(res.headers['retry-after']);
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThan(60);
    expect(retryAfter).toBeLessThanOrEqual(3600);
    expect(sent).toHaveLength(6);
  });

  it('el tope es por usuario: otro usuario no se ve afectado', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { accessToken } = await registered(app);
    for (let i = 0; i < 5; i++) {
      advance(61_000);
      await resend(app, accessToken);
    }
    advance(61_000);
    expect((await resend(app, accessToken)).status).toBe(429);
    const other = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...validRegistration, email: 'bea@example.com' });
    const otherToken = authResponseSchema.parse(other.body).data.accessToken;
    advance(61_000);
    expect((await resend(app, otherToken)).status).toBe(204);
    expect(sent).toHaveLength(8);
  });

  it('un usuario verificado recibe 204 sin consumir el tope', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ mailer });
    const { accessToken } = await registered(app);
    await verify(app, { token: tokenOf(sent[0]!) });
    for (let i = 0; i < 8; i++) expect((await resend(app, accessToken)).status).toBe(204);
    expect(sent).toHaveLength(1);
    expect(
      await getDb().execute(sql`select key from rate_limits where key like 'auth:resend-user%'`),
    ).toMatchObject({ rowCount: 0 });
  });
});

describe('rate limiting de verificación', () => {
  it('verify-email tiene su propio límite', async () => {
    const app = createApp({ authRateLimitMax: 1 });
    expect((await verify(app, { token: 'x' })).status).toBe(400);
    const res = await verify(app, { token: 'x' });
    expect(res.status).toBe(429);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('RATE_LIMITED');
  });

  it('resend-verification tiene su propio límite', async () => {
    const { sent, mailer } = fakeMailer();
    const app = createApp({ authRateLimitMax: 1, mailer });
    const { accessToken } = await registered(app);
    // Pasado el cooldown de 60 s tras el registro (S1), el primer reenvío entra.
    vi.useFakeTimers({ toFake: ['Date'] });
    advance(61_000);
    expect((await resend(app, accessToken)).status).toBe(204);
    vi.useRealTimers();
    const res = await resend(app, accessToken);
    expect(res.status).toBe(429);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('RATE_LIMITED');
    expect(sent).toHaveLength(2);
  });
});

describe('migración 0005', () => {
  it('marca como verificadas todas las cuentas existentes', async () => {
    const dir = fileURLToPath(new URL('../../../db/migrations/', import.meta.url));
    const file = readdirSync(dir).find((name) => name.startsWith('0005_'));
    expect(file).toBeDefined();
    const statements = readFileSync(`${dir}${file}`, 'utf8')
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter((s) => /^update\s/i.test(s));
    expect(statements).toHaveLength(1);

    // Cuentas previas a la migración: con contraseña y de Google, sin verificar.
    const app = createApp();
    const { userId } = await registered(app);
    const [google] = await getDb()
      .insert(users)
      .values({ name: 'G', email: 'g@example.com', passwordHash: null, googleId: 'g-1' })
      .returning();
    await getDb().execute(sql.raw(statements[0]!));
    expect(await isVerified(userId)).toBe(true);
    expect(await isVerified(google!.id)).toBe(true);
  });
});
