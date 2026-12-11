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

async function toError(res: Response): Promise<ApiRequestError> {
  const parsed = apiErrorSchema.safeParse(await res.json().catch(() => null));
  if (parsed.success) {
    const { code, message, details } = parsed.data.error;
    const retryAfter = Number.parseInt(res.headers.get('Retry-After') ?? '', 10);
    return new ApiRequestError(
      res.status,
      code,
      message,
      details,
      Number.isFinite(retryAfter) && retryAfter >= 0 ? retryAfter : undefined,
    );
  }
  return new ApiRequestError(res.status, 'UNKNOWN_ERROR', 'Ocurrió un error inesperado.');
}

let refreshing: Promise<AuthResponse['data'] | null> | null = null;

/** Pide un access token nuevo usando la cookie de refresh. Un solo pedido en vuelo a la vez. */
export function refreshSession(): Promise<AuthResponse['data'] | null> {
  refreshing ??= (async () => {
    try {
      // keepalive: si el usuario navega mientras el refresh está en vuelo, el navegador no
      // lo aborta y guarda la cookie rotada; si no, el token viejo ya quedó revocado.
      const res = await send('/api/v1/auth/refresh', 'POST', undefined, true);
      if (!res.ok) return null;
      const parsed = authResponseSchema.safeParse(await res.json());
      if (!parsed.success) return null;
      setAccessToken(parsed.data.data.accessToken);
      return parsed.data.data;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function apiRequest<T>(path: string, options: RequestOptions<T> = {}): Promise<T> {
  const method = options.method ?? 'GET';
  let res = await send(path, method, options.body);

  if (res.status === 401 && !NO_REFRESH_PATHS.includes(path)) {
    const session = await refreshSession();
    if (!session) {
      setAccessToken(null);
      expiredListeners.forEach((listener) => listener());
      throw await toError(res);
    }
    res = await send(path, method, options.body);
  }

  if (!res.ok) {
    const error = await toError(res);
    if (error.status === 403 && error.code === 'EMAIL_NOT_VERIFIED') {
      notVerifiedListeners.forEach((listener) => listener());
    }
    throw error;
  }
  if (!options.schema || res.status === 204) return undefined as T;

  const parsed = options.schema.safeParse(await res.json());
  if (!parsed.success) {
    throw new ApiRequestError(res.status, 'INVALID_RESPONSE', 'Respuesta inesperada del servidor.');
  }
  return parsed.data;
}
