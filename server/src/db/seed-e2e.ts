import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { exchangeRatesCache } from './schema';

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
await pool.end();
console.log('Cotización E2E sembrada (oficial USD→ARS 1500).');
