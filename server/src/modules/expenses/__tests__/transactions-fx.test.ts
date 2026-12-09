import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiErrorSchema,
  authResponseSchema,
  categoryListResponseSchema,
  transactionResponseSchema,
} from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb } from '../../../config/db';
import { resetDb } from '../../../test/db';
import { register } from '../../../test/auth-helpers';
import type { RateFetcher } from '../../exchange-rates/dolar-api';

const NOW = new Date('2026-12-09T15:00:00Z');
const fetcher = vi.fn<RateFetcher>();
const app = createApp({ now: () => NOW, rateFetcher: fetcher });
const BASE = '/api/v1/expenses/transactions';

beforeEach(async () => {
  await resetDb();
  fetcher.mockReset();
  fetcher.mockResolvedValue({ rate: '1500.5000', fetchedAt: NOW });
});
afterAll(closeDb);

async function session() {
  const { data } = authResponseSchema.parse((await register(app)).body);
  const auth = { Authorization: `Bearer ${data.accessToken}` };
  const cats = categoryListResponseSchema.parse(
    (await request(app).get('/api/v1/expenses/categories').set(auth)).body,
  ).data;
  return { auth, comida: cats.find((c) => c.name === 'Comida')!.id };
}

const txOf = (res: request.Response) => transactionResponseSchema.parse(res.body).data;

describe('movimientos multimoneda', () => {
  it('USD con base ARS: aplica dólar tarjeta y guarda el snapshot con precisión exacta', async () => {
    const s = await session();
    const res = await request(app).post(BASE).set(s.auth).send({
      type: 'expense',
      amount: '20',
      currency: 'USD',
      categoryId: s.comida,
    });
    expect(res.status).toBe(201);
    expect(txOf(res)).toMatchObject({
      amount: '20.00',
      currency: 'USD',
      baseCurrency: 'ARS',
      exchangeRate: '1500.5000',
      exchangeRateSource: 'dolarapi:tarjeta',
      baseAmount: '30010.00',
    });
  });

  it('redondea base_amount a 2 decimales sin error de float', async () => {
    const s = await session();
    fetcher.mockResolvedValue({ rate: '1234.5678', fetchedAt: NOW });
    const res = await request(app).post(BASE).set(s.auth).send({
      type: 'expense',
      amount: '19.99',
      currency: 'USD',
      categoryId: s.comida,
    });
    // 19.99 × 1234.5678 = 24679.010322 → 24679.01
    expect(txOf(res).baseAmount).toBe('24679.01');
  });

  it('una tasa manual pisa la automática', async () => {
    const s = await session();
    const res = await request(app).post(BASE).set(s.auth).send({
      type: 'expense',
      amount: '20',
      currency: 'USD',
      exchangeRate: '1450,25',
      categoryId: s.comida,
    });
    expect(txOf(res)).toMatchObject({
      exchangeRate: '1450.2500',
      exchangeRateSource: 'manual',
      baseAmount: '29005.00',
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('API caída y sin cache → 503 para que el usuario cargue la tasa a mano', async () => {
    const s = await session();
    fetcher.mockRejectedValue(new Error('caída'));
    const res = await request(app).post(BASE).set(s.auth).send({
      type: 'expense',
      amount: '20',
      currency: 'USD',
      categoryId: s.comida,
    });
    expect(res.status).toBe(503);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('RATE_UNAVAILABLE');
  });

  it('API caída con cache vencida: usa el último valor y lo marca en la fuente', async () => {
    const s = await session();
    await request(app).get('/api/v1/exchange-rates?from=USD&to=ARS').set(s.auth);
    const later = createApp({
      now: () => new Date(NOW.getTime() + 3 * 3600_000),
      rateFetcher: async () => {
        throw new Error('caída');
      },
    });
    const res = await request(later).post(BASE).set(s.auth).send({
      type: 'expense',
      amount: '10',
      currency: 'USD',
      categoryId: s.comida,
    });
    expect(txOf(res)).toMatchObject({
      exchangeRate: '1500.5000',
      exchangeRateSource: 'dolarapi:tarjeta:stale',
    });
  });

  it('un par sin cotización automática exige tasa manual', async () => {
    const s = await session();
    const missing = await request(app).post(BASE).set(s.auth).send({
      type: 'expense',
      amount: '10',
      currency: 'EUR',
      categoryId: s.comida,
    });
    expect(missing.status).toBe(400);
    expect(apiErrorSchema.parse(missing.body).error.message).toBe(
      'Ingresá la cotización de EUR a ARS.',
    );
    const ok = await request(app).post(BASE).set(s.auth).send({
      type: 'expense',
      amount: '10',
      currency: 'EUR',
      exchangeRate: '1600',
      categoryId: s.comida,
    });
    expect(txOf(ok)).toMatchObject({ baseAmount: '16000.00', exchangeRateSource: 'manual' });
  });

  it('en moneda base ignora cualquier tasa enviada', async () => {
    const s = await session();
    const res = await request(app).post(BASE).set(s.auth).send({
      type: 'expense',
      amount: '10',
      currency: 'ARS',
      exchangeRate: '5',
      categoryId: s.comida,
    });
    expect(txOf(res)).toMatchObject({
      exchangeRate: '1.0000',
      baseAmount: '10.00',
      exchangeRateSource: 'same_currency',
    });
  });
});

describe('editar el snapshot', () => {
  async function usdTx() {
    const s = await session();
    const tx = txOf(
      await request(app).post(BASE).set(s.auth).send({
        type: 'expense',
        amount: '20',
        currency: 'USD',
        categoryId: s.comida,
      }),
    );
    return { ...s, tx };
  }

  it('ajustar la tasa al valor real cobrado recalcula el monto en base', async () => {
    const { auth, tx } = await usdTx();
    const res = await request(app)
      .patch(`${BASE}/${tx.id}`)
      .set(auth)
      .send({ exchangeRate: '1600' });
    expect(txOf(res)).toMatchObject({
      exchangeRate: '1600.0000',
      exchangeRateSource: 'manual',
      baseAmount: '32000.00',
    });
  });

  it('cambiar solo el monto conserva la tasa del snapshot', async () => {
    const { auth, tx } = await usdTx();
    fetcher.mockResolvedValue({ rate: '9999.0000', fetchedAt: NOW });
    const res = await request(app).patch(`${BASE}/${tx.id}`).set(auth).send({ amount: '30' });
    expect(txOf(res)).toMatchObject({ exchangeRate: '1500.5000', baseAmount: '45015.00' });
  });

  it('pasar a moneda base vuelve la tasa a 1', async () => {
    const { auth, tx } = await usdTx();
    const res = await request(app)
      .patch(`${BASE}/${tx.id}`)
      .set(auth)
      .send({ currency: 'ARS', amount: '30000' });
    expect(txOf(res)).toMatchObject({
      currency: 'ARS',
      exchangeRate: '1.0000',
      exchangeRateSource: 'same_currency',
      baseAmount: '30000.00',
    });
  });

  it('un movimiento viejo conserva su moneda base aunque el usuario la cambie después', async () => {
    const { auth, tx } = await usdTx();
    await request(app).patch('/api/v1/users/me').set(auth).send({ baseCurrency: 'USD' });
    const res = await request(app)
      .patch(`${BASE}/${tx.id}`)
      .set(auth)
      .send({ description: 'Spotify' });
    expect(txOf(res)).toMatchObject({ baseCurrency: 'ARS', baseAmount: '30010.00' });
  });
});
