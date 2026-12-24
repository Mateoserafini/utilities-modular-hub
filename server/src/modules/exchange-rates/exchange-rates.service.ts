import { and, eq } from 'drizzle-orm';
import type { ExchangeRate, RatePair } from '@hub/shared';
import { getDb } from '../../config/db';
import { exchangeRatesCache } from '../../db/schema';
import { AppError } from '../../core/errors/app-error';
import { logError } from '../../core/errors/log-error';
import type { RateFetcher } from './dolar-api';

const TTL_MS = 60 * 60 * 1000;
const SOURCE = 'dolarapi';

export class RateUnavailableError extends AppError {
  constructor() {
    super(503, 'RATE_UNAVAILABLE', 'No pudimos obtener la cotización. Ingresala manualmente.');
  }
}

async function readCache(pair: RatePair) {
  const [row] = await getDb()
    .select()
    .from(exchangeRatesCache)
    .where(
      and(
        eq(exchangeRatesCache.fromCurrency, pair.from),
        eq(exchangeRatesCache.toCurrency, pair.to),
        eq(exchangeRatesCache.rateType, pair.type),
      ),
    )
    .limit(1);
  return row;
}

function toRate(
  pair: RatePair,
  row: { rate: string; source: string; fetchedAt: Date },
  stale: boolean,
): ExchangeRate {
  return {
    ...pair,
    rate: row.rate,
    source: row.source,
    fetchedAt: row.fetchedAt.toISOString(),
    stale,
  };
}

/**
 * Cotización vigente: cache en DB dentro del TTL; si venció, se refresca desde la API externa;
 * si la API falla, se usa el último valor guardado marcado como desactualizado.
 */
export async function getRate(
  pair: RatePair,
  now: Date,
  fetcher: RateFetcher,
): Promise<ExchangeRate> {
  const cached = await readCache(pair);
  if (cached && cached.expiresAt.getTime() > now.getTime()) return toRate(pair, cached, false);

  try {
    const fetched = await fetcher(pair);
    const values = {
      rate: fetched.rate,
      source: SOURCE,
      fetchedAt: fetched.fetchedAt,
      expiresAt: new Date(now.getTime() + TTL_MS),
    };
    await getDb()
      .insert(exchangeRatesCache)
      .values({ fromCurrency: pair.from, toCurrency: pair.to, rateType: pair.type, ...values })
      .onConflictDoUpdate({
        target: [
          exchangeRatesCache.fromCurrency,
          exchangeRatesCache.toCurrency,
          exchangeRatesCache.rateType,
        ],
        set: values,
      });
    return toRate(pair, values, false);
  } catch (err) {
    logError('exchange_rates.refresh_failed', err);
    if (cached) return toRate(pair, cached, true);
    throw new RateUnavailableError();
  }
}
