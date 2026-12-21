import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  authResponseSchema,
  categoryListResponseSchema,
  transactionListResponseSchema,
  transactionResponseSchema,
} from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb } from '../../../config/db';
import { resetDb } from '../../../test/db';
import { register } from '../../../test/auth-helpers';

// 22:30 del 9/12 en Buenos Aires = 01:30 del 10/12 en UTC.
const NOW = new Date('2026-12-10T01:30:00Z');
const app = createApp({ now: () => NOW });
const BASE = '/api/v1/expenses/transactions';

beforeEach(resetDb);
afterAll(closeDb);

async function session(email = 'ana@example.com') {
  const { data } = authResponseSchema.parse((await register(app, { email })).body);
  const cats = categoryListResponseSchema.parse(
    (
      await request(app)
        .get('/api/v1/expenses/categories')
        .set('Authorization', `Bearer ${data.accessToken}`)
    ).body,
  ).data;
  const id = (name: string) => cats.find((c) => c.name === name)!.id;
  return { token: data.accessToken, id };
}

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const create = (t: string, body: object) => request(app).post(BASE).set(auth(t)).send(body);
const list = (t: string, q = '') => request(app).get(`${BASE}${q}`).set(auth(t));
const patch = (t: string, id: string, body: object) =>
  request(app).patch(`${BASE}/${id}`).set(auth(t)).send(body);
const remove = (t: string, id: string) => request(app).delete(`${BASE}/${id}`).set(auth(t));
const txOf = (res: request.Response) => transactionResponseSchema.parse(res.body).data;
const listed = async (t: string) =>
  transactionListResponseSchema.parse((await list(t)).body).data;

describe('POST /expenses/transactions', () => {
  it('registra un gasto en moneda base con snapshot 1:1', async () => {
    const s = await session();
    const res = await create(s.token, {
      type: 'expense',
      amount: '1500,5',
      categoryId: s.id('Comida'),
      occurredAt: '2026-12-05',
    });
    expect(res.status).toBe(201);
    expect(txOf(res)).toMatchObject({
      type: 'expense',
      amount: '1500.50',
      currency: 'ARS',
      baseCurrency: 'ARS',
      exchangeRate: '1.0000',
      exchangeRateSource: 'same_currency',
      baseAmount: '1500.50',
      description: null,
      isRecurring: false,
      occurredAt: '2026-12-05',
      category: { name: 'Comida', icon: 'utensils', archived: false },
    });
  });

  it('sin fecha usa "hoy" en la zona horaria del usuario, no en UTC', async () => {
    const s = await session();
    const res = await create(s.token, {
      type: 'income',
      amount: '100',
      categoryId: s.id('Sueldo'),
    });
    expect(txOf(res).occurredAt).toBe('2026-12-09');
  });

  it('guarda montos grandes y chicos sin error de punto flotante', async () => {
    const s = await session();
    const big = await create(s.token, {
      type: 'income',
      amount: '999999999999.99',
      categoryId: s.id('Sueldo'),
    });
    expect(txOf(big)).toMatchObject({ amount: '999999999999.99', baseAmount: '999999999999.99' });
    const small = await create(s.token, {
      type: 'expense',
      amount: '0.1',
      categoryId: s.id('Comida'),
    });
    expect(txOf(small).amount).toBe('0.10');
  });

  it('guarda descripción y recurrencia', async () => {
    const s = await session();
    const res = await create(s.token, {
      type: 'expense',
      amount: '5000',
      categoryId: s.id('Alquiler'),
      description: ' Depto ',
      isRecurring: true,
    });
    expect(txOf(res)).toMatchObject({ description: 'Depto', isRecurring: true });
  });

  it('una categoría del otro tipo → 400', async () => {
    const s = await session();
    const res = await create(s.token, {
      type: 'expense',
      amount: '10',
      categoryId: s.id('Sueldo'),
    });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.message).toBe(
      'La categoría no corresponde a un gasto.',
    );
    expect(await listed(s.token)).toEqual([]);
  });

  it('categoría de otro usuario → 404', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const res = await create(beto.token, {
      type: 'expense',
      amount: '10',
      categoryId: ana.id('Comida'),
    });
    expect(res.status).toBe(404);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('NOT_FOUND');
    expect(await listed(beto.token)).toEqual([]);
    expect(await listed(ana.token)).toEqual([]);
  });

  it('moneda no soportada → 400', async () => {
    const s = await session();
    const res = await create(s.token, {
      type: 'expense',
      amount: '10',
      currency: 'JPY',
      categoryId: s.id('Comida'),
    });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect(await listed(s.token)).toEqual([]);
  });

  it('monto cero o negativo → 400', async () => {
    const s = await session();
    for (const amount of ['0', '-5']) {
      expect(
        (await create(s.token, { type: 'expense', amount, categoryId: s.id('Comida') })).status,
      ).toBe(400);
    }
    expect(await listed(s.token)).toEqual([]);
  });

  it('monto de 13 dígitos enteros (excede NUMERIC) → 400 y no guarda nada', async () => {
    const s = await session();
    const res = await create(s.token, {
      type: 'expense',
      amount: '1000000000000',
      categoryId: s.id('Comida'),
    });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect(await listed(s.token)).toEqual([]);
  });
});

describe('transacciones sin sesión', () => {
  it('GET, POST, PATCH y DELETE sin token → 401 UNAUTHORIZED', async () => {
    const id = '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f';
    for (const res of [
      await request(app).get(BASE),
      await request(app).post(BASE).send({ type: 'expense', amount: '1', categoryId: id }),
      await request(app).patch(`${BASE}/${id}`).send({ amount: '1' }),
      await request(app).delete(`${BASE}/${id}`),
    ]) {
      expect(res.status).toBe(401);
      expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    }
  });
});

describe('GET /expenses/transactions', () => {
  it('por defecto lista el mes actual del usuario, más recientes primero', async () => {
    const s = await session();
    await create(s.token, {
      type: 'expense',
      amount: '1',
      categoryId: s.id('Comida'),
      occurredAt: '2026-12-01',
    });
    await create(s.token, {
      type: 'expense',
      amount: '2',
      categoryId: s.id('Comida'),
      occurredAt: '2026-12-09',
    });
    await create(s.token, {
      type: 'expense',
      amount: '3',
      categoryId: s.id('Comida'),
      occurredAt: '2026-11-30',
    });
    const res = await list(s.token);
    const body = transactionListResponseSchema.parse(res.body);
    expect(body.meta.month).toBe('2026-12');
    expect(body.data.map((t) => t.amount)).toEqual(['2.00', '1.00']);
  });

  it('filtra por mes, tipo y categoría', async () => {
    const s = await session();
    await create(s.token, {
      type: 'expense',
      amount: '1',
      categoryId: s.id('Comida'),
      occurredAt: '2026-11-10',
    });
    await create(s.token, {
      type: 'expense',
      amount: '2',
      categoryId: s.id('Luz'),
      occurredAt: '2026-11-11',
    });
    await create(s.token, {
      type: 'income',
      amount: '3',
      categoryId: s.id('Sueldo'),
      occurredAt: '2026-11-12',
    });
    const amounts = async (q: string) =>
      transactionListResponseSchema.parse((await list(s.token, q)).body).data.map((t) => t.amount);
    expect(await amounts('?month=2026-11')).toEqual(['3.00', '2.00', '1.00']);
    expect(await amounts('?month=2026-11&type=expense')).toEqual(['2.00', '1.00']);
    expect(await amounts(`?month=2026-11&categoryId=${s.id('Luz')}`)).toEqual(['2.00']);
  });

  it('mes inválido → 400', async () => {
    const s = await session();
    expect((await list(s.token, '?month=2026-13')).status).toBe(400);
  });

  it('no muestra movimientos de otros usuarios y ?categoryId=ajena devuelve [] (TST-045)', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    await create(ana.token, { type: 'expense', amount: '1', categoryId: ana.id('Comida') });
    expect(transactionListResponseSchema.parse((await list(beto.token)).body).data).toHaveLength(0);
    expect(
      transactionListResponseSchema.parse(
        (await list(beto.token, `?categoryId=${ana.id('Comida')}`)).body,
      ).data,
    ).toEqual([]);
  });

  it('un movimiento de categoría archivada sigue en el historial con su nombre', async () => {
    const s = await session();
    await create(s.token, { type: 'expense', amount: '1', categoryId: s.id('Comida') });
    await request(app)
      .delete(`/api/v1/expenses/categories/${s.id('Comida')}`)
      .set(auth(s.token));
    const [tx] = transactionListResponseSchema.parse((await list(s.token)).body).data;
    expect(tx!.category).toMatchObject({ name: 'Comida', archived: true });
  });
});

describe('PATCH /expenses/transactions/:id', () => {
  it('edita monto, fecha, descripción y recalcula el monto en moneda base', async () => {
    const s = await session();
    const tx = txOf(
      await create(s.token, { type: 'expense', amount: '10', categoryId: s.id('Comida') }),
    );
    const res = await patch(s.token, tx.id, {
      amount: '25.75',
      occurredAt: '2026-12-01',
      description: 'Verdulería',
    });
    expect(res.status).toBe(200);
    expect(txOf(res)).toMatchObject({
      amount: '25.75',
      baseAmount: '25.75',
      occurredAt: '2026-12-01',
      description: 'Verdulería',
    });
  });

  it('cambiar el tipo exige una categoría de ese tipo', async () => {
    const s = await session();
    const tx = txOf(
      await create(s.token, { type: 'expense', amount: '10', categoryId: s.id('Comida') }),
    );
    expect((await patch(s.token, tx.id, { type: 'income' })).status).toBe(400);
    expect(await listed(s.token)).toMatchObject([{ id: tx.id, type: 'expense', amount: '10.00' }]);
    const ok = await patch(s.token, tx.id, { type: 'income', categoryId: s.id('Freelance') });
    expect(txOf(ok)).toMatchObject({ type: 'income', category: { name: 'Freelance' } });
  });

  it('no permite pasar a una categoría archivada', async () => {
    const s = await session();
    await create(s.token, { type: 'expense', amount: '1', categoryId: s.id('Comida') });
    const other = txOf(
      await create(s.token, { type: 'expense', amount: '2', categoryId: s.id('Luz') }),
    );
    await request(app)
      .delete(`/api/v1/expenses/categories/${s.id('Comida')}`)
      .set(auth(s.token));
    expect((await patch(s.token, other.id, { categoryId: s.id('Comida') })).status).toBe(404);
  });

  it('editar monto/descripción/fecha de un movimiento cuya categoría está archivada funciona incluso reenviando type y categoryId sin cambiar (BUG-01)', async () => {
    const s = await session();
    const comidaId = s.id('Comida');
    const tx = txOf(await create(s.token, { type: 'expense', amount: '10', categoryId: comidaId }));
    await request(app).delete(`/api/v1/expenses/categories/${comidaId}`).set(auth(s.token));
    const res = await patch(s.token, tx.id, {
      type: 'expense',
      categoryId: comidaId,
      amount: '42.50',
      description: 'Ajuste post-archivo',
      occurredAt: '2026-12-08',
    });
    expect(res.status).toBe(200);
    expect(txOf(res)).toMatchObject({
      amount: '42.50',
      baseAmount: '42.50',
      description: 'Ajuste post-archivo',
      occurredAt: '2026-12-08',
      category: { id: comidaId, archived: true },
    });
  });

  it('PATCH y DELETE con id no-UUID → 400 VALIDATION_ERROR (TST-045)', async () => {
    const s = await session();
    for (const res of [
      await patch(s.token, 'no-es-uuid', { amount: '10' }),
      await remove(s.token, 'no-es-uuid'),
    ]) {
      expect(res.status).toBe(400);
      expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('categoría de otro usuario → 404 y el movimiento no cambia', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const tx = txOf(
      await create(ana.token, { type: 'expense', amount: '10', categoryId: ana.id('Comida') }),
    );
    const res = await patch(ana.token, tx.id, { categoryId: beto.id('Luz') });
    expect(res.status).toBe(404);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('NOT_FOUND');
    expect(await listed(ana.token)).toMatchObject([{ id: tx.id, category: { name: 'Comida' } }]);
  });

  it('movimiento de otro usuario → 404 y no cambia', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const tx = txOf(
      await create(ana.token, { type: 'expense', amount: '10', categoryId: ana.id('Comida') }),
    );
    expect((await patch(beto.token, tx.id, { amount: '1' })).status).toBe(404);
    expect(transactionListResponseSchema.parse((await list(ana.token)).body).data[0]!.amount).toBe(
      '10.00',
    );
  });
});

describe('DELETE /expenses/transactions/:id', () => {
  it('elimina el movimiento → 204', async () => {
    const s = await session();
    const tx = txOf(
      await create(s.token, { type: 'expense', amount: '10', categoryId: s.id('Comida') }),
    );
    expect((await remove(s.token, tx.id)).status).toBe(204);
    expect(transactionListResponseSchema.parse((await list(s.token)).body).data).toHaveLength(0);
  });

  it('movimiento de otro usuario → 404', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const tx = txOf(
      await create(ana.token, { type: 'expense', amount: '10', categoryId: ana.id('Comida') }),
    );
    expect((await remove(beto.token, tx.id)).status).toBe(404);
    expect(await listed(ana.token)).toMatchObject([{ id: tx.id, amount: '10.00' }]);
  });
});
