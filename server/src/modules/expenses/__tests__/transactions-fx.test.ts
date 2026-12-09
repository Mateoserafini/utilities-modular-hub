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
  fetcher.mockResolvedValue({ rate: '1656.7000', fetchedAt: NOW });
});
afterAll(closeDb);

async function session(prefs: object = {}) {
  const { data } = authResponseSchema.parse((await register(app)).body);
  const auth = { Authorization: `Bearer ${data.accessToken}` };
  if (Object.keys(prefs).length) await request(app).patch('/api/v1/users/me').set(auth).send(prefs);
  const cats = categoryListResponseSchema.parse(
    (await request(app).get('/api/v1/expenses/categories').set(auth)).body,
  ).data;
  return { auth, subs: cats.find((c) => c.name === 'Suscripciones')!.id };
}

const txOf = (res: request.Response) => transactionResponseSchema.parse(res.body).data;
const usd = (s: { auth: Record<string, string>; subs: string }, extra: object = {}) =>
  request(app)
    .post(BASE)
    .set(s.auth)
    .send({ type: 'expense', amount: '10', currency: 'USD', categoryId: s.subs, ...extra });

describe('USD con base ARS: oficial + impuestos de tarjeta', () => {
  it('pagando con dólares reproduce impuestito: USD 10 → $ 20.377,41', async () => {
    const s = await session({ cardPaymentMode: 'dollars' });
    const res = await usd(s);
    expect(res.status).toBe(201);
    expect(txOf(res)).toMatchObject({
      amount: '10.00',
      currency: 'USD',
      baseCurrency: 'ARS',
      exchangeRate: '2037.7410',
      exchangeRateSource: 'dolarapi:oficial',
      baseAmount: '20377.41',
      exchangeRateDetails: {
        officialRate: '1656.7000',
        ivaPct: '21.00',
        iibbPct: '2.00',
        gananciasPct: '0.00',
        paymentMode: 'dollars',
      },
    });
  });

  it('por defecto (resumen en pesos) suma Ganancias 30 % → +53 %', async () => {
    const s = await session();
    // 1656.70 × 1.53 = 2534.751 → × 10 = 25347.51
    expect(txOf(await usd(s))).toMatchObject({
      exchangeRate: '2534.7510',
      baseAmount: '25347.51',
      exchangeRateDetails: { gananciasPct: '30.00', paymentMode: 'pesos' },
    });
  });

  it('el modo de pago se puede cambiar solo para un movimiento', async () => {
    const s = await session();
    expect(txOf(await usd(s, { paymentMode: 'dollars' })).exchangeRate).toBe('2037.7410');
  });

  it('usa el IIBB del perfil', async () => {
    const s = await session({ cardPaymentMode: 'dollars', iibbRate: '3,5' });
    // 1656.70 × 1.245 = 2062.5915
    expect(txOf(await usd(s))).toMatchObject({
      exchangeRate: '2062.5915',
      exchangeRateDetails: { iibbPct: '3.50' },
    });
  });

  it('una tasa manual pisa el cálculo y no guarda desglose', async () => {
    const s = await session();
    const res = await usd(s, { exchangeRate: '2100' });
    expect(txOf(res)).toMatchObject({
      exchangeRate: '2100.0000',
      exchangeRateSource: 'manual',
      baseAmount: '21000.00',
      exchangeRateDetails: null,
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('API caída y sin cache → 503 RATE_UNAVAILABLE', async () => {
    const s = await session();
    fetcher.mockRejectedValue(new Error('caída'));
    const res = await usd(s);
    expect(res.status).toBe(503);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('RATE_UNAVAILABLE');
  });

  it('API caída con cache vencida: usa el último oficial y lo marca en la fuente', async () => {
    const s = await session({ cardPaymentMode: 'dollars' });
    await request(app).get('/api/v1/exchange-rates?from=USD&to=ARS').set(s.auth);
    const later = createApp({
      now: () => new Date(NOW.getTime() + 3 * 3600_000),
      rateFetcher: async () => {
        throw new Error('caída');
      },
    });
    const res = await request(later)
      .post(BASE)
      .set(s.auth)
      .send({ type: 'expense', amount: '10', currency: 'USD', categoryId: s.subs });
    expect(txOf(res)).toMatchObject({
      exchangeRate: '2037.7410',
      exchangeRateSource: 'dolarapi:oficial:stale',
    });
  });
});

describe('alcance de la multimoneda', () => {
  it('con base ARS no acepta otras monedas que USD', async () => {
    const s = await session();
    const res = await usd(s, { currency: 'EUR', exchangeRate: '1600' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.message).toBe(
      'Solo podés cargar movimientos en ARS o USD.',
    );
  });

  it('con base USD solo se carga en USD (no hay ARS→USD)', async () => {
    const s = await session({ baseCurrency: 'USD' });
    const res = await usd(s, { currency: 'ARS', exchangeRate: '0.0007' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.message).toBe(
      'Solo podés cargar movimientos en USD.',
    );
    const ok = await usd(s, { currency: 'USD' });
    expect(txOf(ok)).toMatchObject({
      currency: 'USD',
      baseCurrency: 'USD',
      exchangeRate: '1.0000',
      baseAmount: '10.00',
    });
  });

  it('en moneda base ignora tasa y modo de pago enviados', async () => {
    const s = await session();
    const res = await usd(s, { currency: 'ARS', exchangeRate: '5', paymentMode: 'dollars' });
    expect(txOf(res)).toMatchObject({
      exchangeRate: '1.0000',
      baseAmount: '10.00',
      exchangeRateSource: 'same_currency',
      exchangeRateDetails: null,
    });
  });
});

describe('editar el snapshot', () => {
  async function usdTx() {
    const s = await session({ cardPaymentMode: 'dollars' });
    return { ...s, tx: txOf(await usd(s)) };
  }

  it('ajustar la tasa al valor real cobrado recalcula y borra el desglose', async () => {
    const { auth, tx } = await usdTx();
    const res = await request(app)
      .patch(`${BASE}/${tx.id}`)
      .set(auth)
      .send({ exchangeRate: '2050' });
    expect(txOf(res)).toMatchObject({
      exchangeRate: '2050.0000',
      exchangeRateSource: 'manual',
      baseAmount: '20500.00',
      exchangeRateDetails: null,
    });
  });

  it('cambiar el modo de pago recalcula con impuestos', async () => {
    const { auth, tx } = await usdTx();
    const res = await request(app)
      .patch(`${BASE}/${tx.id}`)
      .set(auth)
      .send({ paymentMode: 'pesos' });
    expect(txOf(res)).toMatchObject({
      exchangeRate: '2534.7510',
      baseAmount: '25347.51',
      exchangeRateDetails: { paymentMode: 'pesos' },
    });
  });

  it('cambiar solo el monto conserva tasa y desglose del snapshot', async () => {
    const { auth, tx } = await usdTx();
    fetcher.mockResolvedValue({ rate: '9999.0000', fetchedAt: NOW });
    const res = await request(app).patch(`${BASE}/${tx.id}`).set(auth).send({ amount: '20' });
    expect(txOf(res)).toMatchObject({
      exchangeRate: '2037.7410',
      baseAmount: '40754.82',
      exchangeRateDetails: { officialRate: '1656.7000' },
    });
  });

  it('pasar a moneda base vuelve la tasa a 1', async () => {
    const { auth, tx } = await usdTx();
    const res = await request(app)
      .patch(`${BASE}/${tx.id}`)
      .set(auth)
      .send({ currency: 'ARS', amount: '20000' });
    expect(txOf(res)).toMatchObject({
      currency: 'ARS',
      exchangeRate: '1.0000',
      exchangeRateSource: 'same_currency',
      baseAmount: '20000.00',
      exchangeRateDetails: null,
    });
  });
});
