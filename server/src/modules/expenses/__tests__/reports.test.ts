import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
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

  it('si el usuario cambió de moneda base, los movimientos viejos quedan fuera y se informan', async () => {
    const s = await session();
    await s.add({ type: 'expense', amount: '10', categoryId: s.id('Comida') });
    await request(app).patch('/api/v1/users/me').set(s.auth).send({ baseCurrency: 'USD' });
    await s.add({ type: 'expense', amount: '3', categoryId: s.id('Luz') });
    expect(await s.report('?month=2026-11')).toMatchObject({
      currency: 'USD',
      expense: '3.00',
      excludedCount: 1,
    });
  });

  it('no mezcla datos de otros usuarios', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    await ana.add({ type: 'expense', amount: '10', categoryId: ana.id('Comida') });
    expect((await beto.report('?month=2026-11')).expense).toBe('0.00');
  });

  it('mes inválido → 400', async () => {
    const s = await session();
    const res = await request(app)
      .get('/api/v1/expenses/reports/monthly?month=2026-13')
      .set(s.auth);
    expect(res.status).toBe(400);
  });
});
