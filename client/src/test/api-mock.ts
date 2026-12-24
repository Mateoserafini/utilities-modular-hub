import { vi } from 'vitest';
import type { MonthlyReport } from '@hub/shared';

export const user = {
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
};

export const authOk = { data: { user, accessToken: 'token-1' } };
export const unauthorized = (message = 'La sesión expiró.') => ({
  error: { code: 'UNAUTHORIZED', message, details: [] },
});
export const internalError = (message = 'Error interno.') => ({
  error: { code: 'INTERNAL_ERROR', message, details: [] },
});

/** Rutas sin mock que la app pidió; setup.ts hace fallar el test si quedó alguna. */
export const unmatchedRequests: string[] = [];

type Route = (body: unknown, method: string, url: URL) => [number, unknown?];

/** Preferencias de avisos por defecto (CU-18): los tests de Perfil la montan explícitamente. */
export const defaultNotificationPreferences = {
  data: {
    enabled: true,
    remindersEnabled: true,
    expensesNudgeEnabled: false,
    expensesNudgeTime: '21:00',
    habitsNudgeEnabled: false,
    habitsNudgeTime: '20:00',
    quietStart: null,
    quietEnd: null,
  },
};

export function mockApi(routes: Record<string, Route>) {
  const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const parsed = new URL(url, 'http://localhost');
    const route = Object.entries(routes).find(([path]) => parsed.pathname.endsWith(path));
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    if (!route && (init.method ?? 'GET') === 'GET' && parsed.pathname.endsWith('/reminders/categories')) {
      // Decisión documentada: Recordatorios pide sus categorías en casi todas sus pantallas; sin mock propio, vacías.
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (!route && (init.method ?? 'GET') === 'GET') {
      // Decisión documentada: Perfil y el formulario de recordatorios consultan los dispositivos y los
      // avisos de la cuenta; sin mock propio, ningún dispositivo y las preferencias por defecto. El
      // Resumen pide además la lista de grupos; sin mock propio, ninguno.
      const fallback = /\/(notifications\/subscriptions|groups)$/.test(parsed.pathname)
        ? { data: [] }
        : parsed.pathname.endsWith('/notifications/preferences')
          ? defaultNotificationPreferences
          : null;
      if (fallback) {
        return new Response(JSON.stringify(fallback), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }
    if (!route) {
      const unmatched = `Unmocked: ${init.method ?? 'GET'} ${parsed.pathname}`;
      unmatchedRequests.push(unmatched);
      throw new Error(unmatched);
    }
    const [status, payload] = route[1](body, init.method ?? 'GET', parsed);
    return new Response(payload === undefined ? null : JSON.stringify(payload), {
      status,
      ...(payload !== undefined ? { headers: { 'Content-Type': 'application/json' } } : {}),
    });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

/** Resumen sin movimientos, en la moneda base indicada. */
export const emptyReport = (month: string, currency = 'ARS'): { data: MonthlyReport } => ({
  data: {
    month,
    currency,
    income: '0.00',
    expense: '0.00',
    balance: '0.00',
    excludedCount: 0,
    otherCurrencies: [],
    byCategory: [],
  },
});

export const meOk = (
  overrides: {
    habits?: boolean;
    expenses?: boolean;
    splits?: boolean;
    payments?: boolean;
    reminders?: boolean;
    groups?: boolean;
    user?: Partial<typeof user> & { demoExpiresAt?: string };
  } = {},
) => ({
  data: {
    user: { ...user, ...overrides.user },
    modules: [
      { key: 'expenses', enabled: overrides.expenses ?? true },
      { key: 'habits', enabled: overrides.habits ?? true },
      { key: 'splits', enabled: overrides.splits ?? true },
      { key: 'payments', enabled: overrides.payments ?? true },
      { key: 'reminders', enabled: overrides.reminders ?? true },
      { key: 'groups', enabled: overrides.groups ?? true },
    ],
  },
});
