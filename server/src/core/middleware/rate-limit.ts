import { sql } from 'drizzle-orm';
import type { Request, RequestHandler, Response } from 'express';
import {
  rateLimit,
  type ClientRateLimitInfo,
  type Options,
  type RateLimitRequestHandler,
  type Store,
} from 'express-rate-limit';
import { getDb } from '../../config/db';
import { AppError, ServiceUnavailableError } from '../errors/app-error';

const STORE_UNAVAILABLE = 'No se pudo procesar el pedido. Probá de nuevo en unos minutos.';

/**
 * Store de express-rate-limit sobre Postgres: el contador sobrevive entre instancias serverless.
 * Si la base falla, loguea el evento (sin IP, usuario ni email) y, según `failClosed`, corta con 503
 * o deja pasar la request sin contarla.
 */
class PostgresStore implements Store {
  private windowMs = 60_000;
  readonly localKeys = false;

  constructor(
    readonly name: string,
    private readonly failClosed: boolean,
  ) {}

  get prefix(): string {
    return `auth:${this.name}`;
  }

  private logStoreError(): void {
    console.warn(JSON.stringify({ event: 'auth.rate_limit.store_error', name: this.name }));
  }

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private key(key: string): string {
    return `${this.prefix}:${key}`;
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    try {
      const info = await this.incrementInDb(key);
      await purgeExpiredSometimes();
      return info;
    } catch {
      this.logStoreError();
      if (this.failClosed) throw new ServiceUnavailableError(STORE_UNAVAILABLE);
      return { totalHits: 0, resetTime: undefined };
    }
  }

  private async incrementInDb(key: string): Promise<ClientRateLimitInfo> {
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
    try {
      await getDb().execute(
        sql`update rate_limits set hits = greatest(hits - 1, 0) where key = ${this.key(key)}`,
      );
    } catch {
      this.logStoreError();
    }
  }

  async resetKey(key: string): Promise<void> {
    await getDb().execute(sql`delete from rate_limits where key = ${this.key(key)}`);
  }
}

const WINDOW_MS = 15 * 60 * 1000;

/** Cada cuántos incrementos se borran las filas vencidas (sin cron: el backend es stateless). */
const DEFAULT_PURGE_EVERY = 50;
let purgeEvery = DEFAULT_PURGE_EVERY;
let increments = 0;

/** Gancho para los tests: fija cada cuántos incrementos se limpia y reinicia el contador. */
export function setRateLimitPurgeEvery(every: number): void {
  purgeEvery = every;
  increments = 0;
}

/** Borra las filas vencidas cada `purgeEvery` incrementos. Una falla de la limpieza no afecta al pedido. */
async function purgeExpiredSometimes(): Promise<void> {
  if (++increments % purgeEvery !== 0) return;
  try {
    await getDb().execute(sql`delete from rate_limits where reset_at < now()`);
  } catch {
    // Es mantenimiento: se reintenta en la próxima pasada.
  }
}

/**
 * `failClosed`: para endpoints que mandan mails. Si la base del limitador falla, responde 503
 * sin ejecutar el handler (en vez de dejar pasar sin límite).
 */
export function authRateLimit(
  name: string,
  max: number,
  options: { failClosed?: boolean } = {},
): RateLimitRequestHandler {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: new PostgresStore(name, options.failClosed ?? false),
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
  skip?: (req: Request, res: Response) => Promise<boolean> | boolean;
  failClosed?: boolean;
  /** Las respuestas de error (>= 400) no cuentan para el tope. */
  skipFailedRequests?: boolean;
  /** Cuándo un pedido cuenta como exitoso (con `skipFailedRequests`); por defecto, status < 400. */
  requestWasSuccessful?: (req: Request, res: Response) => boolean;
  /** Clave del contador; por defecto el usuario autenticado. */
  key?: (req: Request, res: Response) => string;
  /** Qué hacer al excederse el tope; por defecto, 429 con `message`. */
  onLimit?: RequestHandler;
  /** Sin headers de rate limit: un tope por cuenta no debe revelar si la cuenta existe. */
  hideHeaders?: boolean;
}): RateLimitRequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.max,
    standardHeaders: options.hideHeaders ? false : 'draft-8',
    legacyHeaders: false,
    store: new PostgresStore(options.name, options.failClosed ?? false),
    // Un reenvío fallido no gasta cupo: se devuelve el conteo cuando la respuesta es un error.
    skipFailedRequests: options.skipFailedRequests ?? false,
    // Va después de requireAuth: sin userId no hay a quién contar (no debería pasar).
    keyGenerator: options.key ?? ((req) => req.userId ?? 'anonymous'),
    ...(options.requestWasSuccessful ? { requestWasSuccessful: options.requestWasSuccessful } : {}),
    validate: { keyGeneratorIpFallback: false },
    ...(options.skip ? { skip: options.skip } : {}),
    handler:
      options.onLimit ??
      ((_req, _res, next) => {
        next(new AppError(429, 'RATE_LIMITED', options.message));
      }),
  });
}
