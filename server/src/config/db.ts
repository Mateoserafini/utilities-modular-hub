import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { logError } from '../core/errors/log-error';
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
  pool.on('error', (err) => logError('db.pool_error', err));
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

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type Executor = Db | Tx;

function hasPgError(err: unknown, matches: (pg: Record<string, unknown>) => boolean): boolean {
  let current: unknown = err;
  while (typeof current === 'object' && current !== null) {
    if (matches(current as Record<string, unknown>)) return true;
    current = 'cause' in current ? (current as { cause: unknown }).cause : undefined;
  }
  return false;
}

/** Sin `constraint`, cualquier violación de unicidad. */
export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  return hasPgError(
    err,
    (pg) => pg.code === '23505' && (constraint === undefined || pg.constraint === constraint),
  );
}

export function isForeignKeyViolation(err: unknown, constraint: string): boolean {
  return hasPgError(err, (pg) => pg.code === '23503' && pg.constraint === constraint);
}
