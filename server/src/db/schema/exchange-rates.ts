import { sql } from 'drizzle-orm';
import { char, numeric, pgTable, timestamp, unique, uuid, varchar } from 'drizzle-orm/pg-core';

export const exchangeRatesCache = pgTable(
  'exchange_rates_cache',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    fromCurrency: char('from_currency', { length: 3 }).notNull(),
    toCurrency: char('to_currency', { length: 3 }).notNull(),
    rateType: varchar('rate_type', { length: 32 }).notNull(),
    rate: numeric('rate', { precision: 14, scale: 4 }).notNull(),
    source: varchar('source', { length: 60 }).notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [unique('exchange_rates_cache_pair_unique').on(t.fromCurrency, t.toCurrency, t.rateType)],
);
