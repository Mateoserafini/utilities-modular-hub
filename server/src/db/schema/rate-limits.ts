import { index, integer, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core';

// Contadores de rate limiting en DB: el backend es stateless (Vercel), sin memoria compartida.
export const rateLimits = pgTable(
  'rate_limits',
  {
    key: varchar('key', { length: 255 }).primaryKey(),
    hits: integer('hits').notNull(),
    resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
  },
  // La limpieza de filas vencidas filtra por reset_at.
  (t) => [index('rate_limits_reset_at_idx').on(t.resetAt)],
);
