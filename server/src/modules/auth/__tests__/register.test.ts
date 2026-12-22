import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { apiErrorSchema, authResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { expenseCategories, refreshTokens, userModules, users } from '../../../db/schema';
import { resetDb } from '../../../test/db';
import { cookieValue, refreshCookieFrom, register } from '../../../test/auth-helpers';
import { registerUser } from '../auth.service';
import { hashToken, verifyAccessToken } from '../tokens';

const app = createApp();

beforeEach(resetDb);
afterAll(closeDb);

describe('POST /api/v1/auth/register', () => {
  it('crea el usuario y devuelve user + accessToken sin password', async () => {
    const res = await register(app, { email: '  Ana@Example.COM ' });
    expect(res.status).toBe(201);
    const { data } = authResponseSchema.parse(res.body);
    expect(data.user).toMatchObject({
      email: 'ana@example.com',
      name: 'Ana Pérez',
      baseCurrency: 'ARS',
      timezone: 'America/Argentina/Buenos_Aires',
      theme: 'light',
      emailVerified: false,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
    await expect(verifyAccessToken(data.accessToken)).resolves.toBe(data.user.id);
  });

  it('setea el refresh token en cookie httpOnly acotada a /api/v1/auth y guarda solo su hash', async () => {
    const res = await register(app);
    const cookie = refreshCookieFrom(res);
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    expect(cookie).toMatch(/SameSite=Lax/i);
    const raw = cookieValue(cookie!);
    const rows = await getDb().select().from(refreshTokens);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).toBe(hashToken(raw));
    expect(rows[0]!.tokenHash).not.toBe(raw);
  });

  it('hashea la contraseña con bcrypt', async () => {
    await register(app);
    const [user] = await getDb().select().from(users);
    expect(user!.passwordHash).toMatch(/^\$2[aby]\$12\$/);
  });

  it('siembra 8 categorías de gasto y 3 de ingreso, todas editables del usuario', async () => {
    const res = await register(app);
    const userId = authResponseSchema.parse(res.body).data.user.id;
    const cats = await getDb()
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.userId, userId));
    const byType = (t: string) =>
      cats
        .filter((c) => c.type === t)
        .map((c) => [c.name, c.icon])
        .sort();
    expect(byType('expense')).toEqual(
      [
        ['Alquiler', 'home'],
        ['Impuestos', 'receipt'],
        ['Luz', 'zap'],
        ['Gas', 'flame'],
        ['Comida', 'utensils'],
        ['Transporte', 'car'],
        ['Suscripciones', 'headphones'],
        ['Otros gastos', 'tag'],
      ].sort(),
    );
    expect(byType('income')).toEqual(
      [
        ['Sueldo', 'briefcase'],
        ['Freelance', 'laptop'],
        ['Otros ingresos', 'wallet'],
      ].sort(),
    );
    for (const c of cats) {
      expect(c.isDefaultSeed).toBe(true);
      expect(c.color).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('activa los módulos expenses, habits, splits, payments y reminders', async () => {
    const res = await register(app);
    const userId = authResponseSchema.parse(res.body).data.user.id;
    const mods = await getDb().select().from(userModules).where(eq(userModules.userId, userId));
    expect(mods.map((m) => [m.moduleKey, m.enabled]).sort()).toEqual([
      ['expenses', true],
      ['groups', true],
      ['habits', true],
      ['payments', true],
      ['reminders', true],
      ['splits', true],
    ]);
  });

  it('usa la zona horaria por defecto si no se envía', async () => {
    const res = await register(app, { timezone: undefined });
    expect(authResponseSchema.parse(res.body).data.user.timezone).toBe(
      'America/Argentina/Buenos_Aires',
    );
  });

  it('email ya registrado (sin importar mayúsculas) → 409', async () => {
    await register(app);
    const res = await register(app, { email: 'ANA@example.com' });
    expect(res.status).toBe(409);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('CONFLICT');
    const rows = await getDb().select().from(users);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.name).toBe('Ana Pérez');
    expect(await getDb().select().from(refreshTokens)).toHaveLength(1);
  });

  it('contraseña débil → 400 VALIDATION_ERROR', async () => {
    const res = await register(app, { password: 'corta' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('con varios problemas, el mensaje es el del primero, en castellano', async () => {
    const res = await register(app, { name: '', password: 'corta' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.message).toBe('El nombre es obligatorio.');
  });

  it('el mensaje de contraseña débil está en castellano', async () => {
    const res = await register(app, { password: 'corta' });
    expect(apiErrorSchema.parse(res.body).error.message).toBe(
      'La contraseña debe tener al menos 8 caracteres.',
    );
  });

  it('email inválido → 400 VALIDATION_ERROR', async () => {
    const res = await register(app, { email: 'no-es-email' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect(await getDb().select().from(users)).toHaveLength(0);
  });

  it('sin body → 400 VALIDATION_ERROR', async () => {
    const res = await request(app).post('/api/v1/auth/register');
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
  });
  it('dos registros simultáneos con el mismo email → exactamente un 201 y un 409 CONFLICT (TST-047)', async () => {
    const [a, b] = await Promise.all([
      request(app).post('/api/v1/auth/register').send({
        name: 'Ana',
        email: 'race@example.com',
        password: 'Password123!',
      }),
      request(app).post('/api/v1/auth/register').send({
        name: 'Ana',
        email: 'race@example.com',
        password: 'Password123!',
      }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await getDb().select().from(users)).toHaveLength(1);
  });
});

describe('registerUser (atomicidad)', () => {
  it('si falla el seeding no queda ningún usuario creado', async () => {
    await expect(
      registerUser(
        { name: 'Ana', email: 'ana@example.com', password: 'secreta123' },
        {
          defaultCategories: [
            { name: 'Repetida', type: 'expense', icon: 'tag', color: '#111111' },
            { name: 'Repetida', type: 'expense', icon: 'tag', color: '#222222' },
          ],
        },
      ),
    ).rejects.toMatchObject({
      cause: { code: '23505', constraint: 'expense_categories_active_name_unique' },
    });
    expect(await getDb().select().from(users)).toHaveLength(0);
    expect(await getDb().select().from(userModules)).toHaveLength(0);
    expect(await getDb().select().from(expenseCategories)).toHaveLength(0);
    expect(await getDb().select().from(refreshTokens)).toHaveLength(0);
  });
});
