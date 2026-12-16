import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { like } from 'drizzle-orm';
import { exchangeRatesCache, rateLimits } from './schema';

// Cotización fija y vigente por años: los E2E nunca llaman a DolarApi real.
config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });
const url = process.env.TEST_DATABASE_URL ?? 'postgres://hub:hub@localhost:5433/hub_test';
const pool = new pg.Pool({ connectionString: url, max: 1 });
const values = {
  rate: '1500.0000',
  source: 'dolarapi',
  fetchedAt: new Date(),
  expiresAt: new Date(Date.now() + 10 * 365 * 24 * 3600_000),
};
await drizzle(pool)
  .insert(exchangeRatesCache)
  .values({ fromCurrency: 'USD', toCurrency: 'ARS', rateType: 'oficial', ...values })
  .onConflictDoUpdate({
    target: [
      exchangeRatesCache.fromCurrency,
      exchangeRatesCache.toCurrency,
      exchangeRatesCache.rateType,
    ],
    set: values,
  });
// Cada corrida de E2E crea cuentas demo: sin esto, la tercera corrida en una hora choca con el
// límite de 5 por hora por IP (CU-19).
await drizzle(pool).delete(rateLimits).where(like(rateLimits.key, 'auth:demo:%'));
await pool.end();
console.log('Cotización E2E sembrada (oficial USD→ARS 1500).');
