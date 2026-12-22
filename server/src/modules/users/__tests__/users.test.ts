import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { apiErrorSchema, authResponseSchema, meResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { userModules, users } from '../../../db/schema';
import { resetDb } from '../../../test/db';
import { register } from '../../../test/auth-helpers';

const app = createApp();

beforeEach(resetDb);
afterAll(closeDb);

async function session(email = 'ana@example.com') {
  const res = await register(app, { email });
  const { data } = authResponseSchema.parse(res.body);
  return { token: data.accessToken, userId: data.user.id };
}

const getMe = (token: string) =>
  request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${token}`);
const patchMe = (token: string, body: unknown) =>
  request(app)
    .patch('/api/v1/users/me')
    .set('Authorization', `Bearer ${token}`)
    .send(body as object);
const toggle = (token: string, key: string, enabled: unknown) =>
  request(app)
    .patch(`/api/v1/users/me/modules/${key}`)
    .set('Authorization', `Bearer ${token}`)
    .send({ enabled });

describe('GET /api/v1/users/me', () => {
  it('devuelve perfil, preferencias y módulos activos', async () => {
    const { token, userId } = await session();
    const res = await getMe(token);
    expect(res.status).toBe(200);
    // Se compara el body crudo: sin passwordHash, googleId ni ningún campo de más.
    expect(res.body.data.user).toEqual({
      id: userId,
      email: 'ana@example.com',
      name: 'Ana Pérez',
      avatarUrl: null,
      baseCurrency: 'ARS',
      timezone: 'America/Argentina/Buenos_Aires',
      theme: 'light',
      emailVerified: true,
      cardPaymentMode: 'pesos',
      iibbRate: '2.00',
    });
    const { data } = meResponseSchema.parse(res.body);
    expect(data.modules).toEqual([
      { key: 'expenses', enabled: true },
      { key: 'habits', enabled: true },
      { key: 'splits', enabled: true },
      { key: 'payments', enabled: true },
      { key: 'reminders', enabled: true },
      { key: 'groups', enabled: true },
    ]);
  });

  it('sin token → 401 UNAUTHORIZED', async () => {
    const res = await request(app).get('/api/v1/users/me');
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
  });

  it('token de un usuario borrado → 401', async () => {
    const { token, userId } = await session();
    await getDb().delete(users).where(eq(users.id, userId));
    expect((await getMe(token)).status).toBe(401);
  });
});

describe('PATCH /api/v1/users/me', () => {
  it('actualiza nombre, moneda base, zona horaria y tema', async () => {
    const { token } = await session();
    const res = await patchMe(token, {
      name: '  Ana María ',
      baseCurrency: 'USD',
      timezone: 'Europe/Madrid',
      theme: 'dark',
    });
    expect(res.status).toBe(200);
    expect(meResponseSchema.parse(res.body).data.user).toMatchObject({
      name: 'Ana María',
      baseCurrency: 'USD',
      timezone: 'Europe/Madrid',
      theme: 'dark',
    });
    expect(meResponseSchema.parse((await getMe(token)).body).data.user.timezone).toBe(
      'Europe/Madrid',
    );
  });

  it('un cambio parcial no toca el resto', async () => {
    const { token } = await session();
    await patchMe(token, { theme: 'dark' });
    const { user } = meResponseSchema.parse((await getMe(token)).body).data;
    expect(user).toMatchObject({ theme: 'dark', baseCurrency: 'ARS', name: 'Ana Pérez' });
  });

  it('no permite cambiar el email ni el id por esta vía', async () => {
    const { token, userId } = await session();
    await patchMe(token, { name: 'Ana', email: 'otro@example.com', id: crypto.randomUUID() });
    const { user } = meResponseSchema.parse((await getMe(token)).body).data;
    expect(user).toMatchObject({ id: userId, email: 'ana@example.com' });
  });

  it('zona horaria inválida → 400', async () => {
    const { token } = await session();
    const res = await patchMe(token, { timezone: 'Mars/Base' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.message).toBe('Zona horaria inválida.');
  });

  it('body vacío → 400', async () => {
    const { token } = await session();
    expect((await patchMe(token, {})).status).toBe(400);
  });

  it('PATCH /users/me y PATCH de módulos sin token → 401 UNAUTHORIZED', async () => {
    for (const res of [
      await request(app).patch('/api/v1/users/me').send({ theme: 'dark' }),
      await request(app).patch('/api/v1/users/me/modules/habits').send({ enabled: false }),
    ]) {
      expect(res.status).toBe(401);
      expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    }
  });

  it('moneda base fuera del catálogo → 400 y el valor anterior se conserva', async () => {
    const { token } = await session();
    const res = await patchMe(token, { baseCurrency: 'XYZ' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.message).toBe('Moneda no soportada.');
    expect(meResponseSchema.parse((await getMe(token)).body).data.user.baseCurrency).toBe('ARS');
  });

  it('solo modifica al usuario del token', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    await patchMe(ana.token, { theme: 'dark' });
    expect(meResponseSchema.parse((await getMe(beto.token)).body).data.user.theme).toBe('light');
  });
});

describe('PATCH /api/v1/users/me/modules/:moduleKey', () => {
  it('desactiva y reactiva un módulo', async () => {
    const { token } = await session();
    const off = await toggle(token, 'habits', false);
    expect(off.status).toBe(200);
    expect(meResponseSchema.parse(off.body).data.modules).toEqual([
      { key: 'expenses', enabled: true },
      { key: 'habits', enabled: false },
      { key: 'splits', enabled: true },
      { key: 'payments', enabled: true },
      { key: 'reminders', enabled: true },
      { key: 'groups', enabled: true },
    ]);
    const on = await toggle(token, 'habits', true);
    expect(meResponseSchema.parse(on.body).data.modules).toContainEqual({
      key: 'habits',
      enabled: true,
    });
  });

  it('un usuario sin fila de splits lo ve activo y puede desactivarlo y reactivarlo', async () => {
    const { token, userId } = await session();
    await getDb()
      .delete(userModules)
      .where(and(eq(userModules.userId, userId), eq(userModules.moduleKey, 'splits')));
    expect(meResponseSchema.parse((await getMe(token)).body).data.modules).toContainEqual({
      key: 'splits',
      enabled: true,
    });
    const off = await toggle(token, 'splits', false);
    expect(off.status).toBe(200);
    expect(meResponseSchema.parse(off.body).data.modules).toContainEqual({
      key: 'splits',
      enabled: false,
    });
    expect(meResponseSchema.parse((await getMe(token)).body).data.modules).toContainEqual({
      key: 'splits',
      enabled: false,
    });
    const on = await toggle(token, 'splits', true);
    expect(meResponseSchema.parse(on.body).data.modules).toContainEqual({
      key: 'splits',
      enabled: true,
    });
  });

  it('un usuario sin fila de payments lo ve activo y puede desactivarlo y reactivarlo', async () => {
    const { token, userId } = await session();
    await getDb()
      .delete(userModules)
      .where(and(eq(userModules.userId, userId), eq(userModules.moduleKey, 'payments')));
    expect(meResponseSchema.parse((await getMe(token)).body).data.modules).toContainEqual({
      key: 'payments',
      enabled: true,
    });
    const off = await toggle(token, 'payments', false);
    expect(off.status).toBe(200);
    expect(meResponseSchema.parse(off.body).data.modules).toContainEqual({
      key: 'payments',
      enabled: false,
    });
    const on = await toggle(token, 'payments', true);
    expect(meResponseSchema.parse(on.body).data.modules).toContainEqual({
      key: 'payments',
      enabled: true,
    });
  });

  it('un usuario sin fila de reminders lo ve activo y puede desactivarlo y reactivarlo (TST-051)', async () => {
    const { token, userId } = await session();
    await getDb()
      .delete(userModules)
      .where(and(eq(userModules.userId, userId), eq(userModules.moduleKey, 'reminders')));
    expect(meResponseSchema.parse((await getMe(token)).body).data.modules).toContainEqual({
      key: 'reminders',
      enabled: true,
    });
    const off = await toggle(token, 'reminders', false);
    expect(off.status).toBe(200);
    expect(meResponseSchema.parse(off.body).data.modules).toContainEqual({
      key: 'reminders',
      enabled: false,
    });
    const on = await toggle(token, 'reminders', true);
    expect(meResponseSchema.parse(on.body).data.modules).toContainEqual({
      key: 'reminders',
      enabled: true,
    });
  });

  it('módulo inexistente → 400', async () => {
    const { token } = await session();
    const res = await toggle(token, 'crypto', true);
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('enabled no booleano → 400', async () => {
    const { token } = await session();
    expect((await toggle(token, 'habits', 'no')).status).toBe(400);
  });

  it('no afecta los módulos de otro usuario', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    await toggle(ana.token, 'expenses', false);
    expect(meResponseSchema.parse((await getMe(beto.token)).body).data.modules).toContainEqual({
      key: 'expenses',
      enabled: true,
    });
  });
});

describe('preferencias de tarjeta', () => {
  it('por defecto: resumen en pesos e IIBB 2 %', async () => {
    const { token, userId } = await session();
    expect((await getMe(token)).body.data.user).toEqual({
      id: userId,
      email: 'ana@example.com',
      name: 'Ana Pérez',
      avatarUrl: null,
      baseCurrency: 'ARS',
      timezone: 'America/Argentina/Buenos_Aires',
      theme: 'light',
      emailVerified: true,
      cardPaymentMode: 'pesos',
      iibbRate: '2.00',
    });
  });

  it('actualiza modo de pago e IIBB', async () => {
    const { token } = await session();
    const res = await patchMe(token, { cardPaymentMode: 'dollars', iibbRate: '3,5' });
    expect(meResponseSchema.parse(res.body).data.user).toMatchObject({
      cardPaymentMode: 'dollars',
      iibbRate: '3.50',
    });
  });

  it('IIBB entero se normaliza a 2 decimales: "10" → "10.00"', async () => {
    const { token } = await session();
    const res = await patchMe(token, { iibbRate: '10' });
    expect(res.status).toBe(200);
    expect(meResponseSchema.parse(res.body).data.user.iibbRate).toBe('10.00');
  });

  it('IIBB fuera de 0–10 % → 400 y el valor anterior se conserva', async () => {
    const { token } = await session();
    for (const iibbRate of ['12', '10.01']) {
      const res = await patchMe(token, { iibbRate });
      expect(res.status).toBe(400);
      expect(apiErrorSchema.parse(res.body).error.message).toBe('IIBB debe estar entre 0 y 10 %.');
    }
    expect(meResponseSchema.parse((await getMe(token)).body).data.user.iibbRate).toBe('2.00');
  });
});
