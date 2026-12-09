import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import * as schema from '../db/schema/index';
import { getEnv } from './env';

type Db = NodePgDatabase<typeof schema>;

let pool: pg.Pool | undefined;
let db: Db | undefined;

export function getDb(): Db {
  if (!db) {
    pool = new pg.Pool({
      connectionString: getEnv().DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 3000,
    });
    db = drizzle(pool, { schema });
  }
  return db;
}

export async function pingDb(): Promise<boolean> {
  try {
    await getDb().execute(sql`select 1`);
    return true;
  } catch {
    return false;
  }
}

export async function closeDb(): Promise<void> {
  await pool?.end();
  pool = undefined;
  db = undefined;
}
