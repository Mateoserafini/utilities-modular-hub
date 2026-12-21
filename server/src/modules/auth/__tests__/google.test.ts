import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { apiErrorSchema, authResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import {
  emailVerificationTokens,
  expenseCategories,
  passwordResetTokens,
  userModules,
  users,
} from '../../../db/schema';
import { resetDb } from '../../../test/db';
import { register, refreshCookieFrom, validRegistration } from '../../../test/auth-helpers';
import type { GoogleIdentity, GoogleVerifier } from '../google-verifier';

const identities: Record<string, GoogleIdentity> = {
  'token-ana': { googleId: 'g-ana', email: 'ana@example.com', name: 'Ana Google' },
  'token-ana-new-email': { googleId: 'g-ana', email: 'ana.nueva@example.com', name: 'Ana' },
  'token-otro-sub': { googleId: 'g-otro', email: 'ana@example.com', name: 'Impostor' },
  'token-nuevo': { googleId: 'g-nuevo', email: 'nuevo@example.com', name: 'Nuevo' },
};

const googleVerifier: GoogleVerifier = async (idToken) => {
  const identity = identities[idToken];
  if (!identity) throw new Error('token inválido');
  return identity;
};

const app = createApp({ googleVerifier });

beforeEach(resetDb);
afterAll(closeDb);

const google = (idToken: string, extra: object = {}) =>
  request(app)
    .post('/api/v1/auth/google')
    .send({ idToken, ...extra });

describe('POST /api/v1/auth/google', () => {
  it('usuario nuevo: lo crea con seeding, sin contraseña y con email verificado', async () => {
    const res = await google('token-nuevo', { timezone: 'Europe/Madrid' });
    expect(res.status).toBe(201);
    const { data } = authResponseSchema.parse(res.body);
    expect(data.user).toMatchObject({
      email: 'nuevo@example.com',
      name: 'Nuevo',
      timezone: 'Europe/Madrid',
      emailVerified: true,
    });
    expect(refreshCookieFrom(res)).toMatch(/HttpOnly/i);

    const [row] = await getDb().select().from(users).where(eq(users.id, data.user.id));
    expect(row).toMatchObject({ googleId: 'g-nuevo', passwordHash: null });
    const cats = await getDb()
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.userId, data.user.id));
    expect(cats).toHaveLength(11);
    const mods = await getDb()
      .select()
      .from(userModules)
      .where(eq(userModules.userId, data.user.id));
    expect(mods).toHaveLength(5);
  });

  it('usuario existente por google_id: inicia sesión aunque cambie el email en Google', async () => {
    const first = authResponseSchema.parse((await google('token-ana')).body).data.user.id;
    const res = await google('token-ana-new-email');
    expect(res.status).toBe(200);
    expect(authResponseSchema.parse(res.body).data.user.id).toBe(first);
  });

  it('cuenta con contraseña y mismo email: vincula Google y la contraseña sigue funcionando', async () => {
    const reg = authResponseSchema.parse((await register(app)).body).data.user.id;
    const res = await google('token-ana');
    expect(res.status).toBe(200);
    expect(authResponseSchema.parse(res.body).data.user.id).toBe(reg);
    const [row] = await getDb().select().from(users).where(eq(users.id, reg));
    expect(row!.googleId).toBe('g-ana');
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: validRegistration.email, password: validRegistration.password });
    expect(login.status).toBe(200);
    expect(await getDb().select().from(users)).toHaveLength(1);
  });

  it('cuenta con contraseña sin verificar y mismo email: Google la toma y anula esa contraseña y sus sesiones', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send(validRegistration);
    expect(reg.status).toBe(201);
    const userId = authResponseSchema.parse(reg.body).data.user.id;
    const attackerRefresh = refreshCookieFrom(reg)!.split(';')[0]!;

    const res = await google('token-ana');
    expect(res.status).toBe(200);
    const { data } = authResponseSchema.parse(res.body);
    expect(data.user.id).toBe(userId);
    expect(data.user.emailVerified).toBe(true);

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: validRegistration.email, password: validRegistration.password });
    expect(login.status).toBe(401);
    const refresh = await request(app).post('/api/v1/auth/refresh').set('Cookie', attackerRefresh);
    expect(refresh.status).toBe(401);
    const googleRefresh = refreshCookieFrom(res)!.split(';')[0]!;
    expect(
      (await request(app).post('/api/v1/auth/refresh').set('Cookie', googleRefresh)).status,
    ).toBe(200);
    expect(await getDb().select().from(emailVerificationTokens)).toHaveLength(0);
    expect(await getDb().select().from(passwordResetTokens)).toHaveLength(0);
  });

  it('al vincular cuenta no verificada limpia tokens de verificación y recuperación pendientes (MED-03)', async () => {
    const withMail = createApp({
      googleVerifier,
      mailer: async () => {},
    });
    const reg = await request(withMail).post('/api/v1/auth/register').send(validRegistration);
    expect(reg.status).toBe(201);
    await request(withMail).post('/api/v1/auth/forgot-password').send({ email: validRegistration.email });
    expect(await getDb().select().from(emailVerificationTokens)).toHaveLength(1);
    expect(await getDb().select().from(passwordResetTokens)).toHaveLength(1);

    const linked = await request(withMail).post('/api/v1/auth/google').send({ idToken: 'token-ana' });
    expect(linked.status).toBe(200);
    expect(await getDb().select().from(emailVerificationTokens)).toHaveLength(0);
    expect(await getDb().select().from(passwordResetTokens)).toHaveLength(0);
  });

  it('dos POST /auth/google simultáneos para el mismo usuario nuevo no devuelven 500 (TST-047)', async () => {
    const [a, b] = await Promise.all([google('token-nuevo'), google('token-nuevo')]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(await getDb().select().from(users)).toHaveLength(1);
  });

  it('email ya vinculado a otra cuenta de Google → 401', async () => {
    await google('token-ana');
    const res = await google('token-otro-sub');
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    const rows = await getDb().select().from(users);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.googleId).toBe('g-ana');
  });

  it('idToken inválido → 401', async () => {
    expect((await google('basura')).status).toBe(401);
  });

  it('sin idToken → 400', async () => {
    expect((await request(app).post('/api/v1/auth/google').send({})).status).toBe(400);
  });

  it('una cuenta solo-Google no puede entrar con contraseña', async () => {
    await google('token-nuevo');
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nuevo@example.com', password: 'cualquiera1' });
    expect(res.status).toBe(401);
  });

  it('sin GOOGLE_CLIENT_ID configurado → 503', async () => {
    const res = await request(createApp())
      .post('/api/v1/auth/google')
      .send({ idToken: 'token-ana' });
    expect(res.status).toBe(503);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('SERVICE_UNAVAILABLE');
  });
});
