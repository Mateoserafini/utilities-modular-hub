import { vi } from 'vitest';

export const user = {
  id: '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f',
  email: 'ana@example.com',
  name: 'Ana',
  avatarUrl: null,
  baseCurrency: 'ARS',
  timezone: 'America/Argentina/Buenos_Aires',
  theme: 'light',
  emailVerified: false,
  cardPaymentMode: 'pesos',
  iibbRate: '2.00',
};

export const authOk = { data: { user, accessToken: 'token-1' } };
export const unauthorized = (message = 'La sesión expiró.') => ({
  error: { code: 'UNAUTHORIZED', message, details: [] },
});

type Route = (body: unknown, method: string, url: URL) => [number, unknown?];

export function mockApi(routes: Record<string, Route>) {
  const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const parsed = new URL(url, 'http://localhost');
    const route = Object.entries(routes).find(([path]) => parsed.pathname.endsWith(path));
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    const [status, payload] = route
      ? route[1](body, init.method ?? 'GET', parsed)
      : [404, { error: { code: 'NOT_FOUND', message: 'x', details: [] } }];
    return new Response(payload === undefined ? null : JSON.stringify(payload), { status });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

export const meOk = (
  overrides: { habits?: boolean; expenses?: boolean; user?: Partial<typeof user> } = {},
) => ({
  data: {
    user: { ...user, ...overrides.user },
    modules: [
      { key: 'expenses', enabled: overrides.expenses ?? true },
      { key: 'habits', enabled: overrides.habits ?? true },
    ],
  },
});
