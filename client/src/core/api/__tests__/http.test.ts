import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  ApiRequestError,
  apiRequest,
  onEmailNotVerified,
  onSessionExpired,
  setAccessToken,
  getAccessToken,
} from '../http';

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const authBody = (accessToken: string) => ({
  data: {
    user: {
      id: '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f',
      email: 'ana@example.com',
      name: 'Ana',
      avatarUrl: null,
      baseCurrency: 'ARS',
      timezone: 'America/Argentina/Buenos_Aires',
      theme: 'light',
      emailVerified: true,
      cardPaymentMode: 'pesos',
      iibbRate: '2.00',
    },
    accessToken,
  },
});

function mockFetch(handler: Handler) {
  const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) =>
    handler(String(input), init),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

const authHeader = (init: RequestInit) => new Headers(init.headers).get('Authorization');
const okSchema = z.object({ data: z.object({ ok: z.boolean() }) });

beforeEach(() => setAccessToken(null));

describe('apiRequest', () => {
  it('agrega el Bearer token', async () => {
    setAccessToken('A1');
    const fetchMock = mockFetch(() => json(200, { data: { ok: true } }));
    await expect(apiRequest('/api/v1/x', { schema: okSchema })).resolves.toEqual({
      data: { ok: true },
    });
    expect(authHeader(fetchMock.mock.calls[0]![1]!)).toBe('Bearer A1');
  });

  it('ante 401 refresca una vez y reintenta con el token nuevo', async () => {
    setAccessToken('viejo');
    const fetchMock = mockFetch((url, init) => {
      if (url.endsWith('/auth/refresh')) return json(200, authBody('nuevo'));
      return authHeader(init) === 'Bearer nuevo'
        ? json(200, { data: { ok: true } })
        : json(401, { error: { code: 'UNAUTHORIZED', message: 'x', details: [] } });
    });
    await expect(apiRequest('/api/v1/x', { schema: okSchema })).resolves.toBeTruthy();
    expect(getAccessToken()).toBe('nuevo');
    expect(fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/auth/refresh'))).toHaveLength(
      1,
    );
  });

  it('el refresh usa keepalive para que una navegación no lo aborte', async () => {
    setAccessToken('viejo');
    const fetchMock = mockFetch((url, init) => {
      if (url.endsWith('/auth/refresh')) return json(200, authBody('nuevo'));
      return authHeader(init) === 'Bearer nuevo'
        ? json(200, { data: { ok: true } })
        : json(401, { error: { code: 'UNAUTHORIZED', message: 'x', details: [] } });
    });
    await apiRequest('/api/v1/x', { schema: okSchema });
    const calls = fetchMock.mock.calls;
    const refreshInit = calls.find(([u]) => String(u).endsWith('/auth/refresh'))![1]!;
    expect(refreshInit.keepalive).toBe(true);
    // El resto de los pedidos no usa keepalive (tiene límite de 64 KB de body).
    const others = calls.filter(([u]) => !String(u).endsWith('/auth/refresh'));
    expect(others.map(([, init]) => init?.keepalive)).toEqual([undefined, undefined]);
  });

  it('varios 401 simultáneos disparan un solo refresh', async () => {
    setAccessToken('viejo');
    const fetchMock = mockFetch((url, init) => {
      if (url.endsWith('/auth/refresh')) return json(200, authBody('nuevo'));
      return authHeader(init) === 'Bearer nuevo'
        ? json(200, { data: { ok: true } })
        : json(401, { error: { code: 'UNAUTHORIZED', message: 'x', details: [] } });
    });
    await Promise.all([
      apiRequest('/api/v1/a', { schema: okSchema }),
      apiRequest('/api/v1/b', { schema: okSchema }),
      apiRequest('/api/v1/c', { schema: okSchema }),
    ]);
    expect(fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/auth/refresh'))).toHaveLength(
      1,
    );
  });

  it('si el refresh falla, limpia la sesión, avisa y lanza 401', async () => {
    setAccessToken('viejo');
    const expired = vi.fn();
    const off = onSessionExpired(expired);
    mockFetch(() =>
      json(401, { error: { code: 'UNAUTHORIZED', message: 'Sesión vencida', details: [] } }),
    );
    const err = await apiRequest('/api/v1/x', { schema: okSchema }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect((err as ApiRequestError).status).toBe(401);
    expect(getAccessToken()).toBeNull();
    expect(expired).toHaveBeenCalledOnce();
    off();
  });

  it('un 401 de login no intenta refrescar', async () => {
    const fetchMock = mockFetch(() =>
      json(401, {
        error: { code: 'UNAUTHORIZED', message: 'Email o contraseña incorrectos.', details: [] },
      }),
    );
    const err = await apiRequest('/api/v1/auth/login', {
      method: 'POST',
      body: {},
      schema: okSchema,
    }).catch((e: unknown) => e);
    expect((err as ApiRequestError).message).toBe('Email o contraseña incorrectos.');
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('traduce el error estándar a ApiRequestError con code y message', async () => {
    mockFetch(() => json(409, { error: { code: 'CONFLICT', message: 'Ya existe', details: [] } }));
    const err = (await apiRequest('/api/v1/x', { schema: okSchema }).catch(
      (e: unknown) => e,
    )) as ApiRequestError;
    expect(err).toMatchObject({ status: 409, code: 'CONFLICT', message: 'Ya existe' });
  });

  it('sin red lanza ApiRequestError NETWORK_ERROR', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    const err = (await apiRequest('/api/v1/x', { schema: okSchema }).catch(
      (e: unknown) => e,
    )) as ApiRequestError;
    expect(err.code).toBe('NETWORK_ERROR');
  });

  it('envía el body como JSON', async () => {
    const fetchMock = mockFetch(() => json(200, { data: { ok: true } }));
    await apiRequest('/api/v1/x', { method: 'POST', body: { a: 1 }, schema: okSchema });
    const init = fetchMock.mock.calls[0]![1]!;
    expect(init.body).toBe('{"a":1}');
    expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
  });

  it('envía FormData sin forzar Content-Type JSON', async () => {
    const fetchMock = mockFetch(() => json(200, { data: { ok: true } }));
    const form = new FormData();
    form.append('avatar', new Blob(['x'], { type: 'image/png' }), 'yo.png');
    await apiRequest('/api/v1/x', { method: 'POST', body: form, schema: okSchema });
    const init = fetchMock.mock.calls[0]![1]!;
    expect(init.body).toBe(form);
    expect(new Headers(init.headers).get('Content-Type')).toBeNull();
  });

  it('una respuesta que no cumple el esquema lanza INVALID_RESPONSE', async () => {
    mockFetch(() => json(200, { data: { ok: 'no-es-booleano' } }));
    const err = (await apiRequest('/api/v1/x', { schema: okSchema }).catch(
      (e: unknown) => e,
    )) as ApiRequestError;
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(err).toMatchObject({
      status: 200,
      code: 'INVALID_RESPONSE',
      message: 'Respuesta inesperada del servidor.',
    });
  });

  it('un error que no es JSON estándar lanza UNKNOWN_ERROR con el status', async () => {
    mockFetch(() => new Response('<html>Bad gateway</html>', { status: 502 }));
    const err = (await apiRequest('/api/v1/x', { schema: okSchema }).catch(
      (e: unknown) => e,
    )) as ApiRequestError;
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(err).toMatchObject({
      status: 502,
      code: 'UNKNOWN_ERROR',
      message: 'Ocurrió un error inesperado.',
    });
  });

  it('si el refresh responde 200 con un cuerpo inválido, la sesión se da por vencida', async () => {
    setAccessToken('viejo');
    const expired = vi.fn();
    const off = onSessionExpired(expired);
    mockFetch((url) =>
      url.endsWith('/auth/refresh')
        ? json(200, { data: { accessToken: 'sin-usuario' } })
        : json(401, { error: { code: 'UNAUTHORIZED', message: 'Sesión vencida', details: [] } }),
    );
    const err = (await apiRequest('/api/v1/x', { schema: okSchema }).catch(
      (e: unknown) => e,
    )) as ApiRequestError;
    expect(err).toMatchObject({ status: 401, message: 'Sesión vencida' });
    expect(getAccessToken()).toBeNull();
    expect(expired).toHaveBeenCalledOnce();
    off();
  });

  it('si el refresh falla por red, la sesión se da por vencida', async () => {
    setAccessToken('viejo');
    const expired = vi.fn();
    const off = onSessionExpired(expired);
    mockFetch((url) => {
      if (url.endsWith('/auth/refresh')) throw new TypeError('Failed to fetch');
      return json(401, { error: { code: 'UNAUTHORIZED', message: 'Sesión vencida', details: [] } });
    });
    const err = (await apiRequest('/api/v1/x', { schema: okSchema }).catch(
      (e: unknown) => e,
    )) as ApiRequestError;
    expect(err).toMatchObject({ status: 401, message: 'Sesión vencida' });
    expect(getAccessToken()).toBeNull();
    expect(expired).toHaveBeenCalledOnce();
    off();
  });

  it('un 403 EMAIL_NOT_VERIFIED avisa, conserva la sesión y lanza el error', async () => {
    setAccessToken('A1');
    const notVerified = vi.fn();
    const off = onEmailNotVerified(notVerified);
    const fetchMock = mockFetch(() =>
      json(403, {
        error: {
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Verificá tu email para continuar.',
          details: [],
        },
      }),
    );
    const err = (await apiRequest('/api/v1/x', { schema: okSchema }).catch(
      (e: unknown) => e,
    )) as ApiRequestError;
    expect(err).toMatchObject({
      status: 403,
      code: 'EMAIL_NOT_VERIFIED',
      message: 'Verificá tu email para continuar.',
    });
    expect(notVerified).toHaveBeenCalledOnce();
    expect(getAccessToken()).toBe('A1');
    expect(fetchMock).toHaveBeenCalledOnce();
    off();
  });

  it('otro 403 no avisa que falta verificar el email', async () => {
    const notVerified = vi.fn();
    const off = onEmailNotVerified(notVerified);
    mockFetch(() => json(403, { error: { code: 'FORBIDDEN', message: 'No', details: [] } }));
    await apiRequest('/api/v1/x', { schema: okSchema }).catch(() => undefined);
    expect(notVerified).not.toHaveBeenCalled();
    off();
  });
});

describe('Retry-After', () => {
  it('un error con Retry-After expone los segundos en retryAfterSeconds', async () => {
    mockFetch(
      () =>
        new Response(
          JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'Esperá.', details: [] } }),
          { status: 429, headers: { 'Retry-After': '42' } },
        ),
    );
    const err = await apiRequest('/api/v1/x', { method: 'POST' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect((err as ApiRequestError).retryAfterSeconds).toBe(42);
  });

  it('sin Retry-After (o inválido) retryAfterSeconds queda indefinido', async () => {
    mockFetch(() => json(400, { error: { code: 'X', message: 'm', details: [] } }));
    const err = await apiRequest('/api/v1/x').catch((e: unknown) => e);
    expect((err as ApiRequestError).retryAfterSeconds).toBeUndefined();
  });

  it('maneja Retry-After con 0, negativos, texto o fecha HTTP', async () => {
    mockFetch(
      () =>
        new Response(JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'x', details: [] } }), {
          status: 429,
          headers: { 'Retry-After': '0' },
        }),
    );
    const zero = (await apiRequest('/api/v1/x').catch((e: unknown) => e)) as ApiRequestError;
    expect(zero.retryAfterSeconds).toBe(0);

    for (const bad of ['-5', 'abc', 'Wed, 21 Oct 2026 07:28:00 GMT']) {
      mockFetch(
        () =>
          new Response(
            JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'x', details: [] } }),
            { status: 429, headers: { 'Retry-After': bad } },
          ),
      );
      const err = (await apiRequest('/api/v1/x').catch((e: unknown) => e)) as ApiRequestError;
      expect(err.retryAfterSeconds).toBeUndefined();
    }
  });
});

describe('casos borde de apiRequest (MED-16 / TST-062)', () => {
  it('204 No Content sin schema resuelve undefined sin intentar parsear JSON', async () => {
    mockFetch(() => new Response(null, { status: 204 }));
    await expect(apiRequest('/api/v1/x', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('si el reintento tras un refresh exitoso vuelve a dar 401, expira la sesión', async () => {
    setAccessToken('viejo');
    const expired = vi.fn();
    const off = onSessionExpired(expired);
    mockFetch((url) =>
      url.endsWith('/auth/refresh')
        ? json(200, authBody('nuevo'))
        : json(401, { error: { code: 'UNAUTHORIZED', message: 'Cuenta borrada', details: [] } }),
    );
    const err = (await apiRequest('/api/v1/x', { schema: okSchema }).catch(
      (e: unknown) => e,
    )) as ApiRequestError;
    expect(err.status).toBe(401);
    expect(getAccessToken()).toBeNull();
    expect(expired).toHaveBeenCalledOnce();
    off();
  });

  it('un 200 con cuerpo no JSON lanza INVALID_RESPONSE en vez de SyntaxError', async () => {
    mockFetch(() => new Response('<html>proxy</html>', { status: 200 }));
    const err = (await apiRequest('/api/v1/x', { schema: okSchema }).catch(
      (e: unknown) => e,
    )) as ApiRequestError;
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(err.code).toBe('INVALID_RESPONSE');
  });

  it('403 DEMO_ACCOUNT no dispara onEmailNotVerified ni onSessionExpired', async () => {
    setAccessToken('demo-tok');
    const expired = vi.fn();
    const notVerified = vi.fn();
    const off1 = onSessionExpired(expired);
    const off2 = onEmailNotVerified(notVerified);
    mockFetch(() =>
      json(403, { error: { code: 'DEMO_ACCOUNT', message: 'No disponible en demo', details: [] } }),
    );
    const err = (await apiRequest('/api/v1/users/me/avatar', { method: 'POST' }).catch(
      (e: unknown) => e,
    )) as ApiRequestError;
    expect(err.code).toBe('DEMO_ACCOUNT');
    expect(expired).not.toHaveBeenCalled();
    expect(notVerified).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe('demo-tok');
    off1();
    off2();
  });

  it('un segundo pedido después de un refresh fallido no queda colgado en una promesa vieja', async () => {
    setAccessToken('viejo');
    mockFetch(() =>
      json(401, { error: { code: 'UNAUTHORIZED', message: 'Vencida', details: [] } }),
    );
    await apiRequest('/api/v1/a', { schema: okSchema }).catch(() => undefined);
    const err = await apiRequest('/api/v1/b', { schema: okSchema }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect((err as ApiRequestError).status).toBe(401);
  });
});
