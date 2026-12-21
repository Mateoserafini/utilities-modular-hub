import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { inArray, isNotNull, like } from 'drizzle-orm';
import { exchangeRatesCache, rateLimits, transactions, users } from './schema';

// Cotización fija y vigente por años: los E2E nunca llaman a DolarApi real.
config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });
const url = process.env.TEST_DATABASE_URL ?? 'postgres://hub:hub@localhost:5433/hub_test';
const pool = new pg.Pool({ connectionString: url, max: 1 });
const db = drizzle(pool);
const values = {
  rate: '1500.0000',
  source: 'dolarapi',
  fetchedAt: new Date(),
  expiresAt: new Date(Date.now() + 10 * 365 * 24 * 3600_000),
};
await db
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
// Cada corrida de E2E crea cuentas demo: limpiar demos acumuladas y sus contadores evita 429/503
// incluso con reuseExistingServer activo (TST-A6).
await db.transaction(async (tx) => {
  const demoUsers = await tx
    .select({ id: users.id })
    .from(users)
    .where(isNotNull(users.demoExpiresAt));
  if (demoUsers.length > 0) {
    const ids = demoUsers.map((u) => u.id);
    await tx.delete(transactions).where(inArray(transactions.userId, ids));
    await tx.delete(users).where(inArray(users.id, ids));
  }
});
await db.delete(rateLimits).where(like(rateLimits.key, 'auth:demo:%'));
await pool.end();
console.log('Cotización E2E sembrada (oficial USD→ARS 1500) y demos limpiadas.');
