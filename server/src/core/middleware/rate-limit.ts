import { sql } from 'drizzle-orm';
import type { Request } from 'express';
import rateLimit, {
  type ClientRateLimitInfo,
  type Options,
  type RateLimitRequestHandler,
  type Store,
} from 'express-rate-limit';
import { getDb } from '../../config/db';
import { AppError } from '../errors/app-error';

/** Store de express-rate-limit sobre Postgres: el contador sobrevive entre instancias serverless. */
class PostgresStore implements Store {
  private windowMs = 60_000;
  readonly localKeys = false;

  constructor(readonly prefix: string) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private key(key: string): string {
    return `${this.prefix}:${key}`;
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const resetAt = new Date(Date.now() + this.windowMs);
    const result = await getDb().execute<{ hits: number; reset_at: Date | string }>(sql`
      insert into rate_limits (key, hits, reset_at)
      values (${this.key(key)}, 1, ${resetAt.toISOString()})
      on conflict (key) do update set
        hits = case when rate_limits.reset_at <= now() then 1 else rate_limits.hits + 1 end,
        reset_at = case when rate_limits.reset_at <= now() then excluded.reset_at else rate_limits.reset_at end
      returning hits, reset_at
    `);
    const row = result.rows[0]!;
    return { totalHits: Number(row.hits), resetTime: new Date(row.reset_at) };
  }

  async decrement(key: string): Promise<void> {
    await getDb().execute(
      sql`update rate_limits set hits = greatest(hits - 1, 0) where key = ${this.key(key)}`,
    );
  }

  async resetKey(key: string): Promise<void> {
    await getDb().execute(sql`delete from rate_limits where key = ${this.key(key)}`);
  }
}

const WINDOW_MS = 15 * 60 * 1000;

export function authRateLimit(name: string, max: number): RateLimitRequestHandler {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: new PostgresStore(`auth:${name}`),
    // Si la DB del limitador falla, no bloqueamos el login: la request sigue y falla o no por sí misma.
    passOnStoreError: true,
    handler: (_req, _res, next) => {
      next(
        new AppError(429, 'RATE_LIMITED', 'Demasiados intentos. Probá de nuevo en unos minutos.'),
      );
    },
  });
}

/**
 * Tope por usuario (no por IP) en una ventana propia. Va después de `requireAuth`.
 * `skip` evita consumir el cupo; la respuesta 429 lleva `Retry-After` con los segundos restantes.
 */
export function userRateLimit(options: {
  name: string;
  windowMs: number;
  max: number;
  message: string;
  skip?: (req: Request) => Promise<boolean>;
}): RateLimitRequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: new PostgresStore(`auth:${options.name}`),
    // Va después de requireAuth: sin userId no hay a quién contar (no debería pasar).
    keyGenerator: (req) => req.userId ?? 'anonymous',
    validate: { keyGeneratorIpFallback: false },
    ...(options.skip ? { skip: options.skip } : {}),
    passOnStoreError: true,
    handler: (_req, _res, next) => {
      next(new AppError(429, 'RATE_LIMITED', options.message));
    },
  });
}
