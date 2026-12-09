import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import * as schema from '../db/schema/index';
import { getEnv } from './env';

export type Db = NodePgDatabase<typeof schema> & { $client: pg.Pool };

const TIMEOUT_MS = 5000;

export function createDb(connectionString: string): Db {
  const pool = new pg.Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 3000,
    query_timeout: TIMEOUT_MS,
    statement_timeout: TIMEOUT_MS,
  });
  // Un cliente inactivo cortado por el servidor emite 'error'; sin listener tira el proceso.
  pool.on('error', (err) => {
    console.error('Error en cliente inactivo de Postgres:', err.message);
  });
  return drizzle(pool, { schema });
}

let db: Db | undefined;

export function getDb(): Db {
  db ??= createDb(getEnv().DATABASE_URL);
  return db;
}

export async function pingDb(target: Db = getDb()): Promise<boolean> {
  try {
    await target.execute(sql`select 1`);
    return true;
  } catch {
    return false;
  }
}

export async function closeDb(): Promise<void> {
  await db?.$client.end();
  db = undefined;
}
