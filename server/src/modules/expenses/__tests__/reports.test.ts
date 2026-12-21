import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiErrorSchema,
  authResponseSchema,
  categoryListResponseSchema,
  monthlyReportResponseSchema,
} from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb } from '../../../config/db';
import { resetDb } from '../../../test/db';
import { register } from '../../../test/auth-helpers';
import type { RateFetcher } from '../../exchange-rates/dolar-api';

// 22:30 del 30/11 en Buenos Aires = 01:30 del 1/12 en UTC.
const NOW = new Date('2026-12-01T01:30:00Z');
const fetcher = vi.fn<RateFetcher>(async () => ({ rate: '1000.0000', fetchedAt: NOW }));
const app = createApp({ now: () => NOW, rateFetcher: fetcher });

beforeEach(resetDb);
afterAll(closeDb);

async function session(email = 'ana@example.com') {
  const { data } = authResponseSchema.parse((await register(app, { email })).body);
  const auth = { Authorization: `Bearer ${data.accessToken}` };
  await request(app)
    .patch('/api/v1/users/me')
    .set(auth)
    .send({ cardPaymentMode: 'dollars', iibbRate: '0' });
  const cats = categoryListResponseSchema.parse(
    (await request(app).get('/api/v1/expenses/categories').set(auth)).body,
  ).data;
  const id = (name: string) => cats.find((c) => c.name === name)!.id;
  const add = (body: object) =>
    request(app)
      .post('/api/v1/expenses/transactions')
      .set(auth)
      .send({ occurredAt: '2026-11-15', ...body });
  const report = async (query = '') =>
    monthlyReportResponseSchema.parse(
      (await request(app).get(`/api/v1/expenses/reports/monthly${query}`).set(auth)).body,
    ).data;
  return { auth, id, add, report };
}

describe('GET /expenses/reports/monthly', () => {
  it('calcula ingresos, gastos y balance en moneda base, mezclando ARS y USD', async () => {
    const s = await session();
    await s.add({ type: 'income', amount: '500000', categoryId: s.id('Sueldo') });
    await s.add({ type: 'expense', amount: '1500.50', categoryId: s.id('Comida') });
    // USD 10 × (1000 × 1.21) = 12100.00
    await s.add({
      type: 'expense',
      amount: '10',
      currency: 'USD',
      categoryId: s.id('Suscripciones'),
    });
    const r = await s.report('?month=2026-11');
    expect(r).toMatchObject({
      month: '2026-11',
      currency: 'ARS',
      income: '500000.00',
      expense: '13600.50',
      balance: '486399.50',
      excludedCount: 0,
      otherCurrencies: [],
    });
  });

  it('suma sin errores de punto flotante (0,10 + 0,20 = 0,30)', async () => {
    const s = await session();
    await s.add({ type: 'expense', amount: '0.10', categoryId: s.id('Comida') });
    await s.add({ type: 'expense', amount: '0.20', categoryId: s.id('Comida') });
    expect((await s.report('?month=2026-11')).expense).toBe('0.30');
  });

  it('desglosa por categoría con porcentaje dentro de su tipo, mayor primero', async () => {
    const s = await session();
    await s.add({ type: 'expense', amount: '750', categoryId: s.id('Comida') });
    await s.add({ type: 'expense', amount: '250', categoryId: s.id('Luz') });
    await s.add({ type: 'income', amount: '100', categoryId: s.id('Sueldo') });
    const { byCategory } = await s.report('?month=2026-11');
    expect(byCategory.map((c) => [c.type, c.name, c.total, c.percentage])).toEqual([
      ['expense', 'Comida', '750.00', '75.0'],
      ['expense', 'Luz', '250.00', '25.0'],
      ['income', 'Sueldo', '100.00', '100.0'],
    ]);
    expect(byCategory[0]).toMatchObject({ icon: 'utensils', archived: false });
  });

  it('el porcentaje se redondea a 1 decimal: tres categorías iguales → 33.3 cada una', async () => {
    const s = await session();
    for (const name of ['Comida', 'Luz', 'Gas']) {
      await s.add({ type: 'expense', amount: '100', categoryId: s.id(name) });
    }
    const { byCategory } = await s.report('?month=2026-11');
    expect(byCategory.map((c) => c.percentage)).toEqual(['33.3', '33.3', '33.3']);
  });

  it('un mes sin movimientos devuelve ceros', async () => {
    const s = await session();
    expect(await s.report('?month=2026-10')).toMatchObject({
      income: '0.00',
      expense: '0.00',
      balance: '0.00',
      byCategory: [],
    });
  });

  it('el balance puede ser negativo', async () => {
    const s = await session();
    await s.add({ type: 'expense', amount: '100', categoryId: s.id('Comida') });
    expect((await s.report('?month=2026-11')).balance).toBe('-100.00');
  });

  it('por defecto usa el mes actual de la zona horaria del usuario', async () => {
    const s = await session();
    await s.add({
      type: 'expense',
      amount: '1',
      categoryId: s.id('Comida'),
      occurredAt: '2026-11-30',
    });
    await s.add({
      type: 'expense',
      amount: '2',
      categoryId: s.id('Comida'),
      occurredAt: '2026-12-01',
    });
    const r = await s.report();
    expect(r).toMatchObject({ month: '2026-11', expense: '1.00' });
  });

  it('las categorías archivadas siguen en el reporte con su nombre', async () => {
    const s = await session();
    await s.add({ type: 'expense', amount: '10', categoryId: s.id('Comida') });
    await request(app)
      .delete(`/api/v1/expenses/categories/${s.id('Comida')}`)
      .set(s.auth);
    const { byCategory } = await s.report('?month=2026-11');
    expect(byCategory[0]).toMatchObject({ name: 'Comida', archived: true, total: '10.00' });
  });

  it('totaliza aparte, sin convertir, los movimientos de cada otra moneda base', async () => {
    const s = await session();
    await s.add({ type: 'income', amount: '100', categoryId: s.id('Sueldo') });
    await s.add({ type: 'expense', amount: '10.50', categoryId: s.id('Comida') });
    await request(app).patch('/api/v1/users/me').set(s.auth).send({ baseCurrency: 'USD' });
    await s.add({ type: 'expense', amount: '3', categoryId: s.id('Luz') });
    const r = await s.report('?month=2026-11');
    expect(r).toMatchObject({ currency: 'USD', income: '0.00', expense: '3.00', excludedCount: 2 });
    expect(r.byCategory.map((c) => c.name)).toEqual(['Luz']);
    expect(r.otherCurrencies).toEqual([
      { currency: 'ARS', income: '100.00', expense: '10.50', balance: '89.50', count: 2 },
    ]);
  });

  it('con varias otras monedas base, da un total por moneda ordenado por código', async () => {
    const s = await session();
    const setBase = (baseCurrency: string) =>
      request(app).patch('/api/v1/users/me').set(s.auth).send({ baseCurrency });
    await setBase('USD');
    await s.add({ type: 'expense', amount: '7', categoryId: s.id('Comida') });
    await setBase('ARS');
    await s.add({ type: 'expense', amount: '10', categoryId: s.id('Comida') });
    await s.add({ type: 'income', amount: '40', categoryId: s.id('Sueldo') });
    await setBase('EUR');
    await s.add({ type: 'expense', amount: '2', categoryId: s.id('Luz') });
    const r = await s.report('?month=2026-11');
    expect(r).toMatchObject({ currency: 'EUR', expense: '2.00', excludedCount: 3 });
    expect(r.otherCurrencies).toEqual([
      { currency: 'ARS', income: '40.00', expense: '10.00', balance: '30.00', count: 2 },
      { currency: 'USD', income: '0.00', expense: '7.00', balance: '-7.00', count: 1 },
    ]);
  });

  it('no mezcla datos de otros usuarios', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    await ana.add({ type: 'expense', amount: '10', categoryId: ana.id('Comida') });
    expect((await beto.report('?month=2026-11')).expense).toBe('0.00');
  });

  it('con month explícito, el 1/12 y el 31/12 entran y el 30/11 y el 1/1 no', async () => {
    const s = await session();
    for (const [amount, occurredAt] of [
      ['1', '2026-11-30'],
      ['10', '2026-12-01'],
      ['100', '2026-12-31'],
      ['1000', '2027-01-01'],
    ] as const) {
      await s.add({ type: 'expense', amount, categoryId: s.id('Comida'), occurredAt });
    }
    expect(await s.report('?month=2026-12')).toMatchObject({ month: '2026-12', expense: '110.00' });
  });

  it('sin sesión → 401 UNAUTHORIZED', async () => {
    const res = await request(app).get('/api/v1/expenses/reports/monthly');
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
  });

  it('mes inválido → 400', async () => {
    const s = await session();
    const res = await request(app)
      .get('/api/v1/expenses/reports/monthly?month=2026-13')
      .set(s.auth);
    expect(res.status).toBe(400);
  });

  it('dos movimientos de 999999999999.99 no provocan overflow NUMERIC(14,2) en la suma mensual (MED-08, TST-054)', async () => {
    const s = await session();
    await s.add({ type: 'income', amount: '999999999999.99', categoryId: s.id('Sueldo') });
    await s.add({ type: 'income', amount: '999999999999.99', categoryId: s.id('Sueldo') });
    const r = await s.report('?month=2026-11');
    expect(r).toMatchObject({
      income: '1999999999999.98',
      expense: '0.00',
      balance: '1999999999999.98',
    });
    expect(r.byCategory).toEqual([
      expect.objectContaining({
        name: 'Sueldo',
        type: 'income',
        total: '1999999999999.98',
        percentage: '100.0',
      }),
    ]);
  });

  it('categorías con mismo monto tienen orden alfabético estable (TST-054)', async () => {
    const s = await session();
    await s.add({ type: 'expense', amount: '100', categoryId: s.id('Transporte') });
    await s.add({ type: 'expense', amount: '100', categoryId: s.id('Alquiler') });
    await s.add({ type: 'expense', amount: '100', categoryId: s.id('Comida') });
    const { byCategory } = await s.report('?month=2026-11');
    expect(byCategory.map((c) => c.name)).toEqual(['Alquiler', 'Comida', 'Transporte']);
  });
});
