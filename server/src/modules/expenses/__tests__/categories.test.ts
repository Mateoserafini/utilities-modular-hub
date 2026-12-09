import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  authResponseSchema,
  categoryDeleteResponseSchema,
  categoryListResponseSchema,
  categoryResponseSchema,
} from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { expenseCategories, transactions } from '../../../db/schema';
import { resetDb } from '../../../test/db';
import { register } from '../../../test/auth-helpers';

const app = createApp();
const BASE = '/api/v1/expenses/categories';

beforeEach(resetDb);
afterAll(closeDb);

async function session(email = 'ana@example.com') {
  const { data } = authResponseSchema.parse((await register(app, { email })).body);
  return { token: data.accessToken, userId: data.user.id };
}

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const list = (t: string, query = '') => request(app).get(`${BASE}${query}`).set(auth(t));
const create = (t: string, body: object) => request(app).post(BASE).set(auth(t)).send(body);
const patch = (t: string, id: string, body: object) =>
  request(app).patch(`${BASE}/${id}`).set(auth(t)).send(body);
const remove = (t: string, id: string) => request(app).delete(`${BASE}/${id}`).set(auth(t));

const mascotas = { name: 'Mascotas', type: 'expense', icon: 'paw-print', color: '#AA33CC' };

async function categoryId(t: string, name: string) {
  const cats = categoryListResponseSchema.parse((await list(t)).body).data;
  return cats.find((c) => c.name === name)!.id;
}

describe('GET /expenses/categories', () => {
  it('lista las 11 categorías sembradas del usuario', async () => {
    const { token } = await session();
    const res = await list(token);
    expect(res.status).toBe(200);
    expect(categoryListResponseSchema.parse(res.body).data).toHaveLength(11);
  });

  it('filtra por tipo', async () => {
    const { token } = await session();
    const income = categoryListResponseSchema.parse((await list(token, '?type=income')).body).data;
    expect(income.map((c) => c.name).sort()).toEqual(['Freelance', 'Otros ingresos', 'Sueldo']);
  });

  it('tipo inválido → 400', async () => {
    const { token } = await session();
    expect((await list(token, '?type=otro')).status).toBe(400);
  });

  it('no muestra categorías de otros usuarios', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    await create(ana.token, mascotas);
    const names = categoryListResponseSchema
      .parse((await list(beto.token)).body)
      .data.map((c) => c.name);
    expect(names).not.toContain('Mascotas');
  });

  it('sin sesión → 401', async () => {
    expect((await request(app).get(BASE)).status).toBe(401);
  });
});

describe('POST /expenses/categories', () => {
  it('crea una categoría personalizada con ícono, color y descripción', async () => {
    const { token } = await session();
    const res = await create(token, { ...mascotas, description: 'Comida y veterinaria' });
    expect(res.status).toBe(201);
    expect(categoryResponseSchema.parse(res.body).data).toMatchObject({
      name: 'Mascotas',
      type: 'expense',
      icon: 'paw-print',
      color: '#aa33cc',
      description: 'Comida y veterinaria',
      isDefaultSeed: false,
    });
  });

  it('nombre duplicado activo del mismo tipo (sin importar mayúsculas) → 409', async () => {
    const { token } = await session();
    const res = await create(token, { ...mascotas, name: 'COMIDA' });
    expect(res.status).toBe(409);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('CONFLICT');
  });

  it('el mismo nombre en el otro tipo está permitido', async () => {
    const { token } = await session();
    expect((await create(token, { ...mascotas, name: 'Comida', type: 'income' })).status).toBe(201);
  });

  it('otro usuario puede usar el mismo nombre', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    expect((await create(ana.token, mascotas)).status).toBe(201);
    expect((await create(beto.token, mascotas)).status).toBe(201);
  });

  it('ícono fuera del catálogo → 400', async () => {
    const { token } = await session();
    expect((await create(token, { ...mascotas, icon: 'skull' })).status).toBe(400);
  });

  it('no acepta user_id del body', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const res = await create(ana.token, { ...mascotas, userId: beto.userId, user_id: beto.userId });
    const id = categoryResponseSchema.parse(res.body).data.id;
    const [row] = await getDb()
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.id, id));
    expect(row!.userId).toBe(ana.userId);
  });
});

describe('PATCH /expenses/categories/:id', () => {
  it('edita una categoría prearmada: nombre, ícono y color', async () => {
    const { token } = await session();
    const id = await categoryId(token, 'Comida');
    const res = await patch(token, id, {
      name: 'Supermercado',
      icon: 'shopping-cart',
      color: '#16A34A',
    });
    expect(res.status).toBe(200);
    expect(categoryResponseSchema.parse(res.body).data).toMatchObject({
      name: 'Supermercado',
      icon: 'shopping-cart',
      color: '#16a34a',
      isDefaultSeed: true,
    });
    const names = categoryListResponseSchema
      .parse((await list(token)).body)
      .data.map((c) => c.name);
    expect(names).toContain('Supermercado');
    expect(names).not.toContain('Comida');
  });

  it('agrega y luego borra la descripción', async () => {
    const { token } = await session();
    const id = await categoryId(token, 'Luz');
    await patch(token, id, { description: 'Edenor' });
    const res = await patch(token, id, { description: null });
    expect(categoryResponseSchema.parse(res.body).data.description).toBeNull();
  });

  it('renombrar a un nombre activo existente → 409', async () => {
    const { token } = await session();
    const id = await categoryId(token, 'Luz');
    expect((await patch(token, id, { name: 'gas' })).status).toBe(409);
  });

  it('categoría de otro usuario → 404 (IDOR)', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const id = await categoryId(ana.token, 'Comida');
    const res = await patch(beto.token, id, { name: 'Hackeada' });
    expect(res.status).toBe(404);
    expect(await categoryId(ana.token, 'Comida')).toBe(id);
  });

  it('id que no es UUID → 400', async () => {
    const { token } = await session();
    expect((await patch(token, 'no-uuid', { name: 'X' })).status).toBe(400);
  });

  it('body vacío → 400', async () => {
    const { token } = await session();
    expect((await patch(token, await categoryId(token, 'Luz'), {})).status).toBe(400);
  });
});

describe('DELETE /expenses/categories/:id', () => {
  it('sin movimientos: la elimina físicamente', async () => {
    const { token } = await session();
    const id = await categoryId(token, 'Gas');
    const res = await remove(token, id);
    expect(res.status).toBe(200);
    expect(categoryDeleteResponseSchema.parse(res.body).data).toEqual({ id, result: 'deleted' });
    expect(
      await getDb().select().from(expenseCategories).where(eq(expenseCategories.id, id)),
    ).toHaveLength(0);
  });

  it('con movimientos: la archiva, la oculta del listado y conserva el historial', async () => {
    const { token, userId } = await session();
    const id = await categoryId(token, 'Comida');
    await getDb().insert(transactions).values({
      userId,
      categoryId: id,
      type: 'expense',
      amount: '1500.00',
      currency: 'ARS',
      baseCurrency: 'ARS',
      baseAmount: '1500.00',
      occurredAt: '2026-12-01',
    });
    const res = await remove(token, id);
    expect(categoryDeleteResponseSchema.parse(res.body).data.result).toBe('archived');
    const names = categoryListResponseSchema
      .parse((await list(token)).body)
      .data.map((c) => c.name);
    expect(names).not.toContain('Comida');
    const [row] = await getDb()
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.id, id));
    expect(row!.archivedAt).not.toBeNull();
    expect(row).toMatchObject({ name: 'Comida', icon: 'utensils' });
  });

  it('tras archivar, se puede crear otra activa con el mismo nombre', async () => {
    const { token, userId } = await session();
    const id = await categoryId(token, 'Comida');
    await getDb().insert(transactions).values({
      userId,
      categoryId: id,
      type: 'expense',
      amount: '10.00',
      currency: 'ARS',
      baseCurrency: 'ARS',
      baseAmount: '10.00',
      occurredAt: '2026-12-01',
    });
    await remove(token, id);
    expect((await create(token, { ...mascotas, name: 'Comida' })).status).toBe(201);
  });

  it('una categoría archivada ya no se puede editar ni borrar → 404', async () => {
    const { token, userId } = await session();
    const id = await categoryId(token, 'Comida');
    await getDb().insert(transactions).values({
      userId,
      categoryId: id,
      type: 'expense',
      amount: '10.00',
      currency: 'ARS',
      baseCurrency: 'ARS',
      baseAmount: '10.00',
      occurredAt: '2026-12-01',
    });
    await remove(token, id);
    expect((await patch(token, id, { name: 'X' })).status).toBe(404);
    expect((await remove(token, id)).status).toBe(404);
  });

  it('categoría de otro usuario → 404 y no se borra', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const id = await categoryId(ana.token, 'Gas');
    expect((await remove(beto.token, id)).status).toBe(404);
    expect(
      await getDb().select().from(expenseCategories).where(eq(expenseCategories.id, id)),
    ).toHaveLength(1);
  });
});
