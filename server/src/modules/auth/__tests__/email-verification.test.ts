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
import type { MailMessage, Mailer } from '../mailer';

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

async function registered(app: ReturnType<typeof createApp>) {
  const res = await signUp(app);
  const { data } = authResponseSchema.parse(res.body);
  return { res, userId: data.user.id, accessToken: data.accessToken };
}

beforeEach(resetDb);
afterEach(() => {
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
  const privateRoutes = [
    '/api/v1/users/me',
    '/api/v1/expenses/categories',
    '/api/v1/habits',
    '/api/v1/exchange-rates?from=USD&to=ARS&type=oficial',
  ];

  it('las rutas privadas responden 403 EMAIL_NOT_VERIFIED', async () => {
    const app = createApp({ mailer: fakeMailer().mailer });
    const { accessToken } = await registered(app);
    for (const route of privateRoutes) {
      const res = await request(app).get(route).set('Authorization', `Bearer ${accessToken}`);
      expect(res.status, route).toBe(403);
      expect(apiErrorSchema.parse(res.body).error, route).toMatchObject(NOT_VERIFIED);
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
    const res = await resend(app, accessToken);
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
    expect((await resend(app, accessToken)).status).toBe(204);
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
