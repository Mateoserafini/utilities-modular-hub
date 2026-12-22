import { sql } from 'drizzle-orm';
import { getDb } from '../config/db';

export async function resetDb(): Promise<void> {
  await getDb().execute(
    sql`truncate table users, expense_groups, rate_limits, exchange_rates_cache restart identity cascade`,
  );
}
