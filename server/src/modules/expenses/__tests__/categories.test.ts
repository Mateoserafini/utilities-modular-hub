import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  authResponseSchema,
  categoryDeleteResponseSchema,
  categoryListResponseSchema,
  categoryResponseSchema,
  transactionListResponseSchema,
} from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { expenseCategories } from '../../../db/schema';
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

const TRANSACTIONS = '/api/v1/expenses/transactions';

/** Carga un gasto por la API para que la categoría tenga historial. */
async function addExpense(t: string, categoryId: string) {
  const res = await request(app)
    .post(TRANSACTIONS)
    .set(auth(t))
    .send({ type: 'expense', amount: '10', categoryId, occurredAt: '2026-12-01' });
  expect(res.status).toBe(201);
}

const historyOf = async (t: string) =>
  transactionListResponseSchema.parse(
    (await request(app).get(`${TRANSACTIONS}?month=2026-12`).set(auth(t))).body,
  ).data;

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
    const created = categoryResponseSchema.parse((await create(ana.token, mascotas)).body).data;
    const idsOf = async (t: string) =>
      categoryListResponseSchema.parse((await list(t)).body).data.map((c) => c.id);
    expect(await idsOf(ana.token)).toContain(created.id);
    expect(await idsOf(beto.token)).not.toContain(created.id);
  });

  it('sin sesión → 401', async () => {
    expect((await request(app).get(BASE)).status).toBe(401);
  });
});

describe('categorías sin sesión', () => {
  it('POST, PATCH y DELETE sin token → 401 UNAUTHORIZED', async () => {
    const id = '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f';
    for (const res of [
      await request(app).post(BASE).send(mascotas),
      await request(app).patch(`${BASE}/${id}`).send({ name: 'X' }),
      await request(app).delete(`${BASE}/${id}`),
    ]) {
      expect(res.status).toBe(401);
      expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    }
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
    const comidas = categoryListResponseSchema
      .parse((await list(token)).body)
      .data.filter((c) => c.name.toLowerCase() === 'comida');
    expect(comidas.map((c) => c.name)).toEqual(['Comida']);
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

  it('nombre de 61 caracteres → 400 y de 60 se acepta', async () => {
    const { token } = await session();
    const res = await create(token, { ...mascotas, name: 'a'.repeat(61) });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect((await create(token, { ...mascotas, name: 'a'.repeat(60) })).status).toBe(201);
  });

  it('descripción de 161 caracteres → 400 y de 160 se acepta', async () => {
    const { token } = await session();
    const res = await create(token, { ...mascotas, description: 'd'.repeat(161) });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect((await create(token, { ...mascotas, description: 'd'.repeat(160) })).status).toBe(201);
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

  it('dos POST simultáneos con el mismo nombre → un 201 y un 409 CONFLICT (TST-045)', async () => {
    const { token } = await session();
    const [a, b] = await Promise.all([create(token, mascotas), create(token, mascotas)]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });

  it('persiste literalmente Unicode, emojis compuestos y texto con etiquetas HTML/SQL sin corrupción (TST-052)', async () => {
    const { token } = await session();
    const name = `<script>👨‍👩‍👧‍👦';--`;
    const description = `Café "doble" & 'medialunas' 🥐`;
    const res = await create(token, { ...mascotas, name, description });
    expect(res.status).toBe(201);
    expect(categoryResponseSchema.parse(res.body).data).toMatchObject({ name, description });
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
    const luz = categoryListResponseSchema
      .parse((await list(token)).body)
      .data.find((c) => c.id === id);
    expect(luz?.name).toBe('Luz');
  });

  it('ícono fuera del catálogo → 400 y el ícono no cambia', async () => {
    const { token } = await session();
    const id = await categoryId(token, 'Luz');
    expect((await patch(token, id, { icon: 'skull' })).status).toBe(400);
    const luz = categoryListResponseSchema
      .parse((await list(token)).body)
      .data.find((c) => c.id === id);
    expect(luz?.icon).toBe('zap');
  });

  it('UUID inexistente → 404 NOT_FOUND', async () => {
    const { token } = await session();
    const res = await patch(token, '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f', { name: 'X' });
    expect(res.status).toBe(404);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('NOT_FOUND');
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
    const { token } = await session();
    const id = await categoryId(token, 'Comida');
    await addExpense(token, id);
    const res = await remove(token, id);
    expect(categoryDeleteResponseSchema.parse(res.body).data.result).toBe('archived');
    const names = categoryListResponseSchema
      .parse((await list(token)).body)
      .data.map((c) => c.name);
    expect(names).not.toContain('Comida');
    const history = await historyOf(token);
    expect(history).toHaveLength(1);
    expect(history[0]!.category).toMatchObject({
      id,
      name: 'Comida',
      icon: 'utensils',
      archived: true,
    });
  });

  it('tras archivar, se puede crear otra activa con el mismo nombre', async () => {
    const { token } = await session();
    const id = await categoryId(token, 'Comida');
    await addExpense(token, id);
    await remove(token, id);
    expect((await create(token, { ...mascotas, name: 'Comida' })).status).toBe(201);
  });

  it('una categoría archivada se puede editar (sigue archivada) pero no borrar → 404', async () => {
    const { token } = await session();
    const id = await categoryId(token, 'Comida');
    await addExpense(token, id);
    await remove(token, id);
    const res = await patch(token, id, { name: 'X' });
    expect(res.status).toBe(200);
    expect(categoryResponseSchema.parse(res.body).data).toMatchObject({ id, name: 'X' });
    const [row] = await getDb()
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.id, id));
    expect(row!.archivedAt).not.toBeNull();
    expect((await remove(token, id)).status).toBe(404);
  });

  it('editar una categoría archivada de otro usuario → 404 y no cambia', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const id = await categoryId(ana.token, 'Comida');
    await addExpense(ana.token, id);
    await remove(ana.token, id);
    expect((await patch(beto.token, id, { name: 'X' })).status).toBe(404);
    const [row] = await getDb()
      .select()
      .from(expenseCategories)
      .where(eq(expenseCategories.id, id));
    expect(row!.name).toBe('Comida');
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
