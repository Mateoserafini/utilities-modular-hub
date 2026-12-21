import { apiErrorSchema, authResponseSchema, type AuthResponse } from '@hub/shared';
import type { ZodType } from 'zod';

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: unknown[] = [],
    /** Segundos de la cabecera Retry-After (429), si vino. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

// El access token vive solo en memoria; el refresh token, en una cookie httpOnly.
let accessToken: string | null = null;
const expiredListeners = new Set<() => void>();
const notVerifiedListeners = new Set<() => void>();

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function onSessionExpired(listener: () => void): () => void {
  expiredListeners.add(listener);
  return () => expiredListeners.delete(listener);
}

/** Avisa cuando el servidor responde 403 EMAIL_NOT_VERIFIED: la cuenta todavía no verificó su email. */
export function onEmailNotVerified(listener: () => void): () => void {
  notVerifiedListeners.add(listener);
  return () => notVerifiedListeners.delete(listener);
}

interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  schema?: ZodType<T>;
}

const NO_REFRESH_PATHS = [
  '/api/v1/auth/login',
  '/api/v1/auth/register',
  '/api/v1/auth/google',
  '/api/v1/auth/refresh',
  '/api/v1/auth/logout',
  '/api/v1/auth/demo',
  '/api/v1/auth/verify-email',
  '/api/v1/auth/forgot-password',
  '/api/v1/auth/reset-password',
];

async function send(
  path: string,
  method: string,
  body: unknown,
  keepalive = false,
): Promise<Response> {
  const headers = new Headers();
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  const isForm = body instanceof FormData;
  // Con FormData el navegador arma el Content-Type multipart con su boundary.
  if (body !== undefined && !isForm) headers.set('Content-Type', 'application/json');
  try {
    return await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      ...(keepalive ? { keepalive: true } : {}),
      ...(body !== undefined ? { body: isForm ? body : JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ApiRequestError(0, 'NETWORK_ERROR', 'No se pudo conectar con el servidor.');
  }
}

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined;
  const trimmed = header.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const seconds = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(seconds) ? seconds : undefined;
}

async function toError(res: Response): Promise<ApiRequestError> {
  const parsed = apiErrorSchema.safeParse(await res.json().catch(() => null));
  if (parsed.success) {
    const { code, message, details } = parsed.data.error;
    return new ApiRequestError(
      res.status,
      code,
      message,
      details,
      parseRetryAfter(res.headers.get('Retry-After')),
    );
  }
  return new ApiRequestError(res.status, 'UNKNOWN_ERROR', 'Ocurrió un error inesperado.');
}

function expireIfUnchanged(expectedToken: string | null): void {
  // Si ya arrancó otra sesión con un token nuevo, no la pisamos con el 401 de un pedido viejo.
  if (accessToken !== expectedToken) return;
  setAccessToken(null);
  expiredListeners.forEach((listener) => listener());
}

type RefreshResult =
  | { status: 'ok'; data: AuthResponse['data'] }
  | { status: 'unauthorized'; tokenBefore: string | null }
  | { status: 'error'; tokenBefore: string | null };

let refreshing: Promise<RefreshResult> | null = null;

function runRefresh(): Promise<RefreshResult> {
  refreshing ??= (async (): Promise<RefreshResult> => {
    const tokenBefore = accessToken;
    try {
      // keepalive: si el usuario navega mientras el refresh está en vuelo, el navegador no
      // lo aborta y guarda la cookie rotada; si no, el token viejo ya quedó revocado.
      const res = await send('/api/v1/auth/refresh', 'POST', undefined, true);
      if (res.status === 401) return { status: 'unauthorized', tokenBefore };
      if (!res.ok) return { status: 'error', tokenBefore };
      const parsed = authResponseSchema.safeParse(await res.json().catch(() => null));
      if (!parsed.success) return { status: 'error', tokenBefore };
      if (accessToken === tokenBefore) {
        setAccessToken(parsed.data.data.accessToken);
      }
      return { status: 'ok', data: parsed.data.data };
    } catch {
      return { status: 'error', tokenBefore };
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Pide un access token nuevo usando la cookie de refresh. Un solo pedido en vuelo a la vez. */
export async function refreshSession(): Promise<AuthResponse['data'] | null> {
  const result = await runRefresh();
  if (result.status === 'ok') return result.data;
  // Si había sesión activa y el servidor confirmó 401, avisamos para cerrar sesión y redirigir al login.
  if (result.status === 'unauthorized' && result.tokenBefore !== null) {
    expireIfUnchanged(result.tokenBefore);
  }
  return null;
}

export async function apiRequest<T>(path: string, options: RequestOptions<T> = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const tokenSent = accessToken;
  let res = await send(path, method, options.body);

  if (res.status === 401 && !NO_REFRESH_PATHS.includes(path)) {
    let retryToken: string | null = null;
    if (accessToken && accessToken !== tokenSent) {
      // Otro pedido ya rotó el token mientras este estaba en vuelo: reintentamos sin refrescar otra vez.
      retryToken = accessToken;
    } else {
      const refreshed = await runRefresh();
      if (refreshed.status !== 'ok') {
        expireIfUnchanged(tokenSent);
        throw await toError(res);
      }
      retryToken = refreshed.data.accessToken;
    }
    res = await send(path, method, options.body);
    if (res.status === 401) {
      expireIfUnchanged(retryToken);
      throw await toError(res);
    }
  }

  if (!res.ok) {
    const error = await toError(res);
    if (error.status === 403 && error.code === 'EMAIL_NOT_VERIFIED') {
      notVerifiedListeners.forEach((listener) => listener());
    }
    throw error;
  }
  if (!options.schema || res.status === 204) return undefined as T;

  const parsed = options.schema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) {
    throw new ApiRequestError(res.status, 'INVALID_RESPONSE', 'Respuesta inesperada del servidor.');
  }
  return parsed.data;
}
