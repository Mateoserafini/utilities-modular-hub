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

const listOf = async (auth: Record<string, string>) =>
  (await request(app).get(`${BASE}?month=2026-12`).set(auth)).body.data as unknown[];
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
    expect(txOf(res).exchangeRateDetails).toEqual({
      officialRate: '1656.7000',
      ivaPct: '21.00',
      iibbPct: '2.00',
      gananciasPct: '0.00',
      paymentMode: 'dollars',
    });
  });

  it('por defecto (resumen en pesos) suma Ganancias 30 % → +53 %', async () => {
    const s = await session();
    // 1656.70 × 1.53 = 2534.751 → × 10 = 25347.51
    const tx = txOf(await usd(s));
    expect(tx).toMatchObject({
      exchangeRate: '2534.7510',
      baseAmount: '25347.51',
      exchangeRateDetails: { gananciasPct: '30.00', paymentMode: 'pesos' },
    });
    expect(tx.exchangeRateDetails).toEqual({
      officialRate: '1656.7000',
      ivaPct: '21.00',
      iibbPct: '2.00',
      gananciasPct: '30.00',
      paymentMode: 'pesos',
    });
  });

  it('el modo de pago se puede cambiar solo para un movimiento', async () => {
    const s = await session();
    expect(txOf(await usd(s, { paymentMode: 'dollars' })).exchangeRate).toBe('2037.7410');
    // El siguiente, sin paymentMode, vuelve a la preferencia del usuario (pesos).
    expect(txOf(await usd(s)).exchangeRate).toBe('2534.7510');
  });

  it('redondea el monto convertido a 2 decimales (half-up): 0,05 → 101,89 y 0,07 → 142,64', async () => {
    const s = await session({ cardPaymentMode: 'dollars' });
    // 0.05 × 2037.7410 = 101.88705 ; 0.07 × 2037.7410 = 142.64187
    expect(txOf(await usd(s, { amount: '0.05' })).baseAmount).toBe('101.89');
    expect(txOf(await usd(s, { amount: '0.07' })).baseAmount).toBe('142.64');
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

  it('API caída y sin cache, pero con tasa manual → 201 con fuente manual', async () => {
    const s = await session();
    fetcher.mockRejectedValue(new Error('caída'));
    const res = await usd(s, { exchangeRate: '1600' });
    expect(res.status).toBe(201);
    expect(txOf(res)).toMatchObject({
      exchangeRateSource: 'manual',
      baseAmount: '16000.00',
      exchangeRateDetails: null,
    });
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
    expect(await listOf(s.auth)).toEqual([]);
  });

  it('con base USD solo se carga en USD (no hay ARS→USD)', async () => {
    const s = await session({ baseCurrency: 'USD' });
    const res = await usd(s, { currency: 'ARS', exchangeRate: '0.0007' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.message).toBe(
      'Solo podés cargar movimientos en USD.',
    );
    expect(await listOf(s.auth)).toEqual([]);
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

  describe('movimiento con tasa manual', () => {
    async function manualTx() {
      const s = await session({ cardPaymentMode: 'dollars' });
      return { ...s, tx: txOf(await usd(s, { exchangeRate: '2050' })) };
    }

    it('cambiar solo el monto conserva la tasa manual y recalcula base_amount = ROUND(monto × tasa, 2)', async () => {
      const { auth, tx } = await manualTx();
      fetcher.mockResolvedValue({ rate: '9999.0000', fetchedAt: NOW });
      const res = await request(app).patch(`${BASE}/${tx.id}`).set(auth).send({ amount: '10.05' });
      expect(txOf(res)).toMatchObject({
        amount: '10.05',
        exchangeRate: '2050.0000',
        exchangeRateSource: 'manual',
        exchangeRateDetails: null,
        baseAmount: '20602.50',
      });
      expect(fetcher).toHaveBeenCalledTimes(0);
    });

    it('cambiar descripción, fecha o categoría conserva la tasa manual', async () => {
      const { auth, tx } = await manualTx();
      fetcher.mockResolvedValue({ rate: '9999.0000', fetchedAt: NOW });
      const res = await request(app)
        .patch(`${BASE}/${tx.id}`)
        .set(auth)
        .send({ description: 'Hosting', occurredAt: '2026-12-01' });
      expect(txOf(res)).toMatchObject({
        description: 'Hosting',
        occurredAt: '2026-12-01',
        exchangeRate: '2050.0000',
        exchangeRateSource: 'manual',
        baseAmount: '20500.00',
      });
    });

    it('pedir un modo de pago es un cambio explícito: reemplaza la tasa manual por la automática', async () => {
      const { auth, tx } = await manualTx();
      const res = await request(app)
        .patch(`${BASE}/${tx.id}`)
        .set(auth)
        .send({ paymentMode: 'pesos' });
      expect(txOf(res)).toMatchObject({
        exchangeRate: '2534.7510',
        exchangeRateSource: 'dolarapi:oficial',
        baseAmount: '25347.51',
        exchangeRateDetails: { paymentMode: 'pesos' },
      });
    });
  });

  it('tras cambiar la base del usuario a USD, editar un movimiento viejo conserva su base ARS', async () => {
    const { auth, tx } = await usdTx();
    await request(app).patch('/api/v1/users/me').set(auth).send({ baseCurrency: 'USD' });
    const res = await request(app).patch(`${BASE}/${tx.id}`).set(auth).send({ amount: '20' });
    expect(res.status).toBe(200);
    expect(txOf(res)).toMatchObject({
      currency: 'USD',
      baseCurrency: 'ARS',
      exchangeRate: '2037.7410',
      baseAmount: '40754.82',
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

  it('PATCH ARS → USD (automática y manual), rechazo a EUR y tasa manual con 4 decimales (TST-044)', async () => {
    const s = await session({ cardPaymentMode: 'dollars' });
    const ars = txOf(await usd(s, { currency: 'ARS', amount: '10' }));
    const toAutoUsd = await request(app)
      .patch(`${BASE}/${ars.id}`)
      .set(s.auth)
      .send({ currency: 'USD' });
    expect(toAutoUsd.status).toBe(200);
    expect(txOf(toAutoUsd)).toMatchObject({
      currency: 'USD',
      exchangeRate: '2037.7410',
      exchangeRateSource: 'dolarapi:oficial',
      exchangeRateDetails: { officialRate: '1656.7000', paymentMode: 'dollars' },
    });

    const ars2 = txOf(await usd(s, { currency: 'ARS', amount: '10' }));
    const toManualUsd = await request(app)
      .patch(`${BASE}/${ars2.id}`)
      .set(s.auth)
      .send({ currency: 'USD', exchangeRate: '1450.1234', amount: '0.01' });
    expect(toManualUsd.status).toBe(200);
    expect(txOf(toManualUsd)).toMatchObject({
      currency: 'USD',
      exchangeRate: '1450.1234',
      exchangeRateSource: 'manual',
      exchangeRateDetails: null,
      baseAmount: '14.50',
    });

    const toEur = await request(app)
      .patch(`${BASE}/${ars2.id}`)
      .set(s.auth)
      .send({ currency: 'EUR' });
    expect(toEur.status).toBe(400);
    expect(apiErrorSchema.parse(toEur.body).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('monto convertido fuera de rango (NUMERIC(14,2))', () => {
  const OVERFLOW = 'El monto convertido a la moneda base es demasiado grande.';
  const MAX = '999999999999.99';

  it('crear con tasa automática: 400 VALIDATION_ERROR y no guarda nada', async () => {
    const s = await session({ cardPaymentMode: 'dollars' });
    const res = await usd(s, { amount: MAX });
    expect(res.status).toBe(400);
    const error = apiErrorSchema.parse(res.body).error;
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe(OVERFLOW);
    expect(await listOf(s.auth)).toEqual([]);
  });

  it('crear con tasa manual: 400 VALIDATION_ERROR y no guarda nada', async () => {
    const s = await session();
    const res = await usd(s, { amount: MAX, exchangeRate: '1000' });
    expect(res.status).toBe(400);
    const error = apiErrorSchema.parse(res.body).error;
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe(OVERFLOW);
    expect(await listOf(s.auth)).toEqual([]);
  });

  it('el máximo exacto sí se guarda (999999999999.99 × 1)', async () => {
    const s = await session();
    const res = await usd(s, { amount: MAX, exchangeRate: '1' });
    expect(res.status).toBe(201);
    expect(txOf(res).baseAmount).toBe(MAX);
  });

  it('editar la tasa a un valor que desborda: 400 y el movimiento queda igual', async () => {
    const s = await session({ cardPaymentMode: 'dollars' });
    const tx = txOf(await usd(s, { amount: '100000000' }));
    const res = await request(app)
      .patch(`${BASE}/${tx.id}`)
      .set(s.auth)
      .send({ exchangeRate: '99999' });
    expect(res.status).toBe(400);
    const error = apiErrorSchema.parse(res.body).error;
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe(OVERFLOW);
    expect(await listOf(s.auth)).toEqual([JSON.parse(JSON.stringify(tx))]);
  });

  it('editar solo el monto a uno que desborda con la tasa guardada: 400 y queda igual', async () => {
    const s = await session({ cardPaymentMode: 'dollars' });
    const tx = txOf(await usd(s));
    const res = await request(app).patch(`${BASE}/${tx.id}`).set(s.auth).send({ amount: MAX });
    expect(res.status).toBe(400);
    const error = apiErrorSchema.parse(res.body).error;
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe(OVERFLOW);
    expect(await listOf(s.auth)).toEqual([JSON.parse(JSON.stringify(tx))]);
  });
});

describe('PATCH con cotización manual en moneda base', () => {
  const MESSAGE = 'Un movimiento en la moneda base no lleva cotización.';

  async function patchAndExpectRejection(currency: 'ARS' | 'USD', body: object) {
    const s = await session();
    const tx = txOf(await usd(s, { currency }));
    const res = await request(app).patch(`${BASE}/${tx.id}`).set(s.auth).send(body);
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: MESSAGE,
    });
    expect((await listOf(s.auth))[0]).toEqual(tx);
  }

  it('sobre un movimiento en moneda base → 400 y no cambia nada', async () => {
    await patchAndExpectRejection('ARS', { exchangeRate: '5', amount: '99' });
  });

  it('al pasar de USD a la moneda base → 400 y no cambia nada', async () => {
    await patchAndExpectRejection('USD', { currency: 'ARS', exchangeRate: '5' });
  });
});
