import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todayInTimeZone } from '@hub/shared';
import { setAccessToken } from '../../core/api/http';
import {
  defaultNotificationPreferences,
  emptyReport,
  meOk,
  mockApi,
  unauthorized,
  user,
} from '../../test/api-mock';
import { App } from '../App';

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

const month = todayInTimeZone('America/Argentina/Buenos_Aires').slice(0, 7);
const hubData = {
  '/expenses/reports/monthly': () => [200, emptyReport(month)] as [number, unknown],
  '/expenses/categories': () => [200, { data: [] }] as [number, unknown],
  '/expenses/transactions': () => [200, { data: [], meta: { month } }] as [number, unknown],
  '/habits': () => [200, { data: [], meta: { date: `${month}-01` } }] as [number, unknown],
  '/reminders': () => [200, { data: [], meta: { today: `${month}-01` } }] as [number, unknown],
};

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000 - 60_000).toISOString();
const demoUser = (hours = 24) => ({
  ...user,
  name: 'Cuenta demo',
  demoExpiresAt: inHours(hours),
});
const rateLimited = {
  error: {
    code: 'RATE_LIMITED',
    message: 'Ya creaste varias cuentas demo. Probá de nuevo en un rato.',
    details: [],
  },
};

beforeEach(() => setAccessToken(null));
afterEach(() => void vi.useRealTimers());

describe('botón "Probar sin registrarte"', () => {
  for (const path of ['/', '/login']) {
    it(`en ${path} crea la cuenta demo con la zona horaria del navegador y abre el Hub`, async () => {
      const api = mockApi({
        '/auth/refresh': () => [401, unauthorized()],
        '/auth/demo': () => [201, { data: { user: demoUser(), accessToken: 'demo-token' } }],
        '/users/me': () => [200, meOk({ user: demoUser() })],
        ...hubData,
      });
      renderAt(path);
      const u = userEvent.setup();
      // En / hay dos (hero y cierre de la landing): se usa la del hero.
      const scope =
        path === '/' ? await screen.findByRole('region', { name: 'Inicio' }) : document.body;
      await u.click(await within(scope).findByRole('button', { name: 'Probar sin registrarte' }));
      expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
      expect(window.location.pathname).toBe('/');
      const call = api.mock.calls.find(([url]) => String(url).endsWith('/auth/demo'))!;
      expect((call[1] as RequestInit).method).toBe('POST');
      expect(JSON.parse(String((call[1] as RequestInit).body))).toEqual({
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
    });
  }

  it('muestra el mensaje del servidor si falla (429) y no entra', async () => {
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/demo': () => [429, rateLimited],
    });
    renderAt('/login');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Probar sin registrarte' }));
    expect(
      await screen.findByText('Ya creaste varias cuentas demo. Probá de nuevo en un rato.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Probar sin registrarte' })).toBeEnabled();
    expect(window.location.pathname).toBe('/login');
  });

  it('muestra el error si el servidor devuelve 503 (tope global) o falla la red y rehabilita el botón', async () => {
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/demo': () => [
        503,
        {
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'Hay muchas cuentas demo activas en este momento.',
            details: [],
          },
        },
      ],
    });
    renderAt('/login');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Probar sin registrarte' }));
    expect(
      await screen.findByText('Hay muchas cuentas demo activas en este momento.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Probar sin registrarte' })).toBeEnabled();

    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/demo': () => {
        throw new TypeError('Failed to fetch');
      },
    });
    await u.click(screen.getByRole('button', { name: 'Probar sin registrarte' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo conectar con el servidor.',
    );
    expect(screen.getByRole('button', { name: 'Probar sin registrarte' })).toBeEnabled();
  });

  it('queda deshabilitado mientras el pedido está en curso', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/demo': () => [429, rateLimited],
    });
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/auth/demo')) await gate;
      return original(input, init);
    }) as typeof fetch;
    renderAt('/');
    const u = userEvent.setup();
    const hero = within(await screen.findByRole('region', { name: 'Inicio' }));
    await u.click(hero.getByRole('button', { name: 'Probar sin registrarte' }));
    expect(hero.getByRole('button', { name: 'Probar sin registrarte' })).toBeDisabled();
    release();
    await waitFor(() =>
      expect(hero.getByRole('button', { name: 'Probar sin registrarte' })).toBeEnabled(),
    );
  });
});

describe('banner de cuenta demo', () => {
  it('muestra las horas que faltan y "Crear cuenta" cierra la sesión y lleva a /register', async () => {
    mockApi({
      '/auth/refresh': () => [200, { data: { user: demoUser(5), accessToken: 't' } }],
      '/users/me': () => [200, meOk({ user: demoUser(5) })],
      '/auth/logout': () => [204],
      ...hubData,
    });
    renderAt('/');
    const banner = await screen.findByRole('region', { name: 'Cuenta demo' });
    expect(banner).toHaveTextContent('Cuenta demo: se borra en 5 horas.');
    const u = userEvent.setup();
    await u.click(within(banner).getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByRole('heading', { name: 'Crear cuenta' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/register');
    expect(screen.getByLabelText('Nombre')).toHaveValue('');
  });

  it('muestra "1 hora" en singular si falta menos de 1 hora o si ya venció', async () => {
    const expired = {
      ...user,
      name: 'Cuenta demo',
      demoExpiresAt: new Date(Date.now() - 60_000).toISOString(),
    };
    mockApi({
      '/auth/refresh': () => [200, { data: { user: expired, accessToken: 't' } }],
      '/users/me': () => [200, meOk({ user: expired })],
      ...hubData,
    });
    renderAt('/');
    const banner = await screen.findByRole('region', { name: 'Cuenta demo' });
    expect(banner).toHaveTextContent('Cuenta demo: se borra en 1 hora.');
  });

  // La demo se crea a las 12:00 del server y vence 24 h después; se fija solo el reloj del visitante.
  it.each([
    ['atrasado 1 s', '2026-03-10T11:59:59Z', '24 horas'],
    ['atrasado 5 min', '2026-03-10T11:55:00Z', '24 horas'],
    ['en hora', '2026-03-10T12:00:00Z', '24 horas'],
    ['adelantado 1 h 5 min', '2026-03-10T13:05:00Z', '23 horas'],
    ['en la última hora', '2026-03-11T11:30:00Z', '1 hora'],
  ])('con el reloj del visitante %s (%s) muestra "%s"', async (_, clientNow, left) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(clientNow));
    const demo = { ...user, name: 'Cuenta demo', demoExpiresAt: '2026-03-11T12:00:00.000Z' };
    mockApi({
      '/auth/refresh': () => [200, { data: { user: demo, accessToken: 't' } }],
      '/users/me': () => [200, meOk({ user: demo })],
      ...hubData,
    });
    renderAt('/');
    const banner = await screen.findByRole('region', { name: 'Cuenta demo' });
    expect(banner).toHaveTextContent(`Cuenta demo: se borra en ${left}.`);
  });

  it('una cuenta real no muestra banner', async () => {
    mockApi({
      '/auth/refresh': () => [200, { data: { user, accessToken: 't' } }],
      '/users/me': () => [200, meOk()],
      ...hubData,
    });
    renderAt('/');
    await screen.findByRole('heading', { name: 'Resumen' });
    expect(screen.queryByRole('region', { name: 'Cuenta demo' })).not.toBeInTheDocument();
  });
});

describe('Perfil de cuenta demo', () => {
  it('no deja subir foto ni muestra el email, pero sí muestra Notificaciones y avisos', async () => {
    mockApi({
      '/auth/refresh': () => [200, { data: { user: demoUser(), accessToken: 't' } }],
      '/users/me': () => [200, meOk({ user: demoUser() })],
      '/notifications/preferences': () => [200, defaultNotificationPreferences],
    });
    renderAt('/profile');
    expect(
      await screen.findByText('No disponible en la cuenta demo. Creá una cuenta para usarla.'),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Cambiar foto')).not.toBeInTheDocument();
    expect(screen.queryByText(/Email:/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Nombre')).toBeEnabled();
    expect(screen.getByRole('heading', { name: 'Notificaciones' })).toBeInTheDocument();
    expect(await screen.findByRole('form', { name: 'Qué avisos recibir' })).toBeInTheDocument();
  });

  it('una cuenta real conserva la subida de foto y el email', async () => {
    mockApi({
      '/auth/refresh': () => [200, { data: { user, accessToken: 't' } }],
      '/users/me': () => [200, meOk()],
      '/notifications/preferences': () => [200, defaultNotificationPreferences],
    });
    renderAt('/profile');
    expect(await screen.findByLabelText('Cambiar foto')).toBeInTheDocument();
    expect(screen.getByText('Email: ana@example.com')).toBeInTheDocument();
  });
});
