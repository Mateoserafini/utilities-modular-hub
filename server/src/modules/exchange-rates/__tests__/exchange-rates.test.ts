import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { apiErrorSchema, authResponseSchema, exchangeRateResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { exchangeRatesCache } from '../../../db/schema';
import { resetDb } from '../../../test/db';
import { register } from '../../../test/auth-helpers';
import { createDolarApiFetcher, type RateFetcher } from '../dolar-api';

let now = new Date('2026-12-09T15:00:00Z');
const fetcher = vi.fn<RateFetcher>();
const app = createApp({ now: () => now, rateFetcher: fetcher });
const URL_ = '/api/v1/exchange-rates?from=USD&to=ARS&type=oficial';

beforeEach(async () => {
  await resetDb();
  now = new Date('2026-12-09T15:00:00Z');
  fetcher.mockReset();
  fetcher.mockResolvedValue({ rate: '1500.5000', fetchedAt: now });
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(closeDb);

async function token() {
  return authResponseSchema.parse((await register(app)).body).data.accessToken;
}
const get = async (t: string) => request(app).get(URL_).set('Authorization', `Bearer ${t}`);
const minutes = (m: number) => new Date(now.getTime() + m * 60_000);

describe('GET /exchange-rates', () => {
  it('sin cache: consulta DolarApi, guarda en DB y devuelve la cotización', async () => {
    const res = await get(await token());
    expect(res.status).toBe(200);
    expect(exchangeRateResponseSchema.parse(res.body).data).toMatchObject({
      from: 'USD',
      to: 'ARS',
      type: 'oficial',
      rate: '1500.5000',
      source: 'dolarapi',
      stale: false,
    });
    const [row] = await getDb().select().from(exchangeRatesCache);
    expect(row).toMatchObject({
      rate: '1500.5000',
      fromCurrency: 'USD',
      toCurrency: 'ARS',
      rateType: 'oficial',
    });
    expect(row!.expiresAt.getTime() - now.getTime()).toBe(60 * 60_000);
  });

  it('dentro del TTL lee de la cache sin llamar a la API', async () => {
    const t = await token();
    await get(t);
    now = minutes(59);
    fetcher.mockResolvedValue({ rate: '9999.0000', fetchedAt: now });
    const res = await get(t);
    expect(exchangeRateResponseSchema.parse(res.body).data.rate).toBe('1500.5000');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('en el límite exacto de 60 minutos ya está vencida y refresca', async () => {
    const t = await token();
    await get(t);
    now = minutes(60);
    fetcher.mockResolvedValue({ rate: '1510.0000', fetchedAt: now });
    expect(exchangeRateResponseSchema.parse((await get(t)).body).data.rate).toBe('1510.0000');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('vencido el TTL refresca y actualiza la cache', async () => {
    const t = await token();
    await get(t);
    now = minutes(61);
    fetcher.mockResolvedValue({ rate: '1520.0000', fetchedAt: now });
    expect(exchangeRateResponseSchema.parse((await get(t)).body).data.rate).toBe('1520.0000');
    const rows = await getDb().select().from(exchangeRatesCache);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.rate).toBe('1520.0000');
  });

  it('si la API falla y hay cache vencida, la usa marcándola como desactualizada', async () => {
    const t = await token();
    await get(t);
    now = minutes(120);
    fetcher.mockRejectedValue(new Error('DolarApi caída'));
    const res = await get(t);
    expect(res.status).toBe(200);
    expect(exchangeRateResponseSchema.parse(res.body).data).toMatchObject({
      rate: '1500.5000',
      stale: true,
    });
  });

  it('si la API falla y no hay cache → 503 RATE_UNAVAILABLE', async () => {
    fetcher.mockRejectedValue(new Error('DolarApi caída'));
    const res = await get(await token());
    expect(res.status).toBe(503);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('RATE_UNAVAILABLE');
  });

  it('el log distingue una falla de DolarApi de una de la base, sin los valores de la consulta', async () => {
    const t = await token();
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const logged = () =>
      log.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);

    fetcher.mockRejectedValueOnce(new Error('DolarApi respondió 500'));
    expect((await get(t)).status).toBe(503);
    expect(logged()).toMatchObject([
      {
        event: 'exchange_rates.refresh_failed',
        errors: [{ name: 'Error', message: 'DolarApi respondió 500' }],
      },
    ]);

    // Postgres rechaza el guardado y cita el valor en su mensaje.
    log.mockClear();
    fetcher.mockResolvedValueOnce({ rate: 'valor-privado', fetchedAt: now });
    expect((await get(t)).status).toBe(503);
    expect(logged()).toMatchObject([
      {
        event: 'exchange_rates.refresh_failed',
        errors: [
          { query: expect.stringContaining('insert into "exchange_rates_cache"') },
          { code: '22P02' },
        ],
      },
    ]);
    const line = String(log.mock.calls[0]![0]);
    expect(line).not.toContain('valor-privado');
    expect(line).not.toContain('params:');
  });

  it('par no soportado → 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .get('/api/v1/exchange-rates?from=EUR&to=ARS')
      .set('Authorization', `Bearer ${await token()}`);
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('sin sesión → 401 UNAUTHORIZED', async () => {
    const res = await request(app).get(URL_);
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
  });
});

describe('createDolarApiFetcher', () => {
  const json = (body: unknown, status = 200) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status }));

  it('usa el valor de venta del dólar oficial, envía Accept JSON y timeout de 3 s', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetchImpl = json({
      compra: 1400,
      venta: 1520.5,
      casa: 'oficial',
      fechaActualizacion: '2026-12-09T14:00:00.000Z',
    });
    const result = await createDolarApiFetcher(fetchImpl)({
      from: 'USD',
      to: 'ARS',
      type: 'oficial',
    });
    expect(result).toEqual({ rate: '1520.5000', fetchedAt: new Date('2026-12-09T14:00:00.000Z') });
    expect(timeout).toHaveBeenCalledWith(3000);
    expect(fetchImpl).toHaveBeenCalledWith('https://dolarapi.com/v1/dolares/oficial', {
      headers: { Accept: 'application/json' },
      signal: expect.any(AbortSignal),
    });
  });

  it('rechaza con ZodError payloads inválidos (venta no numérica, venta <= 0 o fecha sin offset)', async () => {
    const pair = { from: 'USD', to: 'ARS', type: 'oficial' } as const;
    for (const bad of [
      { venta: 'mucho', fechaActualizacion: '2026-12-09T14:00:00.000Z' },
      { venta: 0, fechaActualizacion: '2026-12-09T14:00:00.000Z' },
      { venta: -10, fechaActualizacion: '2026-12-09T14:00:00.000Z' },
      { venta: 1500, fechaActualizacion: '2026-12-09T14:00:00' },
    ]) {
      await expect(createDolarApiFetcher(json(bad))(pair)).rejects.toBeInstanceOf(ZodError);
    }
  });

  it('un HTTP de error, JSON inválido o TimeoutError rechazan con su error específico', async () => {
    const pair = { from: 'USD', to: 'ARS', type: 'oficial' } as const;
    await expect(createDolarApiFetcher(json({}, 500))(pair)).rejects.toThrow(
      'DolarApi respondió 500',
    );
    const badJson = vi.fn(async () => new Response('<html>error</html>', { status: 200 }));
    await expect(createDolarApiFetcher(badJson)(pair)).rejects.toBeInstanceOf(SyntaxError);
    const timedOut = vi.fn(async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    });
    await expect(createDolarApiFetcher(timedOut)(pair)).rejects.toMatchObject({
      name: 'TimeoutError',
    });
  });
});

describe('conversión de la venta a decimal', () => {
  const pair = { from: 'USD', to: 'ARS', type: 'oficial' } as const;
  const rateFor = (venta: string) =>
    createDolarApiFetcher(
      vi.fn(
        async () =>
          new Response(`{"venta":${venta},"fechaActualizacion":"2026-12-09T14:00:00.000Z"}`),
      ),
    )(pair);

  it('conserva exactamente hasta 4 decimales', async () => {
    for (const [venta, rate] of [
      ['1455', '1455.0000'],
      ['1656.7', '1656.7000'],
      ['1520.1234', '1520.1234'],
      ['0.0001', '0.0001'],
      ['9999999999.9999', '9999999999.9999'],
    ] as const) {
      await expect(rateFor(venta)).resolves.toMatchObject({ rate });
    }
  });

  it('rechaza más de 4 decimales, infinito y valores que no entran en NUMERIC(14,4)', async () => {
    for (const venta of ['1520.12345', '0.00001', '1e999', '1e21', '10000000000']) {
      await expect(rateFor(venta), venta).rejects.toBeInstanceOf(ZodError);
    }
  });
});
