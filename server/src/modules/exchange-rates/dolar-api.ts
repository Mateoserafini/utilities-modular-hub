import { rateSchema, type RatePair } from '@hub/shared';
import { z } from 'zod';

export interface FetchedRate {
  rate: string;
  fetchedAt: Date;
}

export type RateFetcher = (pair: RatePair) => Promise<FetchedRate>;

const responseSchema = z.object({
  // Texto decimal exacto, sin redondear: más de 4 decimales o fuera de NUMERIC(14,4) es inválido.
  venta: z.number().positive().transform(String).pipe(rateSchema),
  fechaActualizacion: z.iso.datetime({ offset: true }),
});

const TIMEOUT_MS = 3000;

/** Cliente de DolarApi (https://dolarapi.com). Valida la respuesta con Zod: es un borde externo. */
export function createDolarApiFetcher(fetchImpl: typeof fetch = fetch): RateFetcher {
  return async (pair) => {
    const res = await fetchImpl(`https://dolarapi.com/v1/dolares/${pair.type}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`DolarApi respondió ${res.status}`);
    const body = responseSchema.parse(await res.json());
    return { rate: body.venta, fetchedAt: new Date(body.fechaActualizacion) };
  };
}
