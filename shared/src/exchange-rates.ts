import { z } from 'zod';

export const RATE_TYPES = ['oficial'] as const;
export type RateType = (typeof RATE_TYPES)[number];

export interface RatePair {
  from: 'USD';
  to: 'ARS';
  type: RateType;
}

/** v1: la multimoneda es solo USD con moneda base ARS (cotización oficial + impuestos de tarjeta). */
export function autoRatePair(from: string, to: string): RatePair | null {
  return from === 'USD' && to === 'ARS' ? { from: 'USD', to: 'ARS', type: 'oficial' } : null;
}

export const exchangeRateQuerySchema = z.object({
  from: z.literal('USD', { message: 'Solo hay cotización automática de USD a ARS.' }),
  to: z.literal('ARS', { message: 'Solo hay cotización automática de USD a ARS.' }),
  type: z.enum(RATE_TYPES).default('oficial'),
});

export const exchangeRateSchema = z.object({
  from: z.string(),
  to: z.string(),
  type: z.string(),
  rate: z.string(),
  source: z.string(),
  fetchedAt: z.string(),
  /** true si la API externa falló y se usa el último valor guardado, ya vencido. */
  stale: z.boolean(),
});
export type ExchangeRate = z.infer<typeof exchangeRateSchema>;

export const exchangeRateResponseSchema = z.object({ data: exchangeRateSchema });
