import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { todayInTimeZone } from '@hub/shared';
import { setAccessToken } from '../../core/api/http';
import { authOk, emptyReport, meOk, mockApi, unauthorized } from '../../test/api-mock';
import { App } from '../App';

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

const month = todayInTimeZone('America/Argentina/Buenos_Aires').slice(0, 7);

/** Lo que piden el Hub y Gastos al montarse (módulos, resumen, categorías, movimientos y hábitos). */
const hubData = {
  '/users/me': () => [200, meOk()] as [number, unknown],
  '/expenses/reports/monthly': () => [200, emptyReport(month)] as [number, unknown],
  '/expenses/categories': () => [200, { data: [] }] as [number, unknown],
  '/expenses/transactions': () => [200, { data: [], meta: { month } }] as [number, unknown],
  '/habits': () => [200, { data: [], meta: { date: `${month}-01` } }] as [number, unknown],
  '/reminders': () => [200, { data: [], meta: { today: `${month}-01` } }] as [number, unknown],
};

beforeEach(() => setAccessToken(null));

describe('rutas y sesión', () => {
  it('sin sesión, / muestra la landing en lugar de redirigir al login', async () => {
    mockApi({ '/auth/refresh': () => [401, unauthorized()] });
    renderAt('/');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'Tu plata, tus hábitos y tus pendientes en un solo lugar.',
    );
    expect(window.location.pathname).toBe('/');
  });

  it('con cookie de refresh válida, / muestra el Hub', async () => {
    mockApi({ '/auth/refresh': () => [200, authOk], ...hubData });
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
    expect(screen.getByText('Hola, Ana')).toBeInTheDocument();
  });

  it('con sesión, /login redirige al Hub', async () => {
    mockApi({ '/auth/refresh': () => [200, authOk], ...hubData });
    renderAt('/login');
    expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
  });
});

describe('login', () => {
  it('credenciales válidas entran al Hub', async () => {
    const api = mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/login': () => [200, authOk],
      ...hubData,
    });
    renderAt('/login');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await u.type(screen.getByLabelText('Contraseña'), 'secreta123');
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
    const loginCall = api.mock.calls.find(([url]) => String(url).endsWith('/auth/login'))!;
    expect(JSON.parse(String(loginCall[1]!.body))).toEqual({
      email: 'ana@example.com',
      password: 'secreta123',
    });
  });

  it('credenciales inválidas muestran el mensaje del servidor', async () => {
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/login': () => [401, unauthorized('Email o contraseña incorrectos.')],
    });
    renderAt('/login');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await u.type(screen.getByLabelText('Contraseña'), 'mala12345');
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email o contraseña incorrectos.');
  });
});

describe('errores de conexión y de sesión', () => {
  it('si falla la conexión al iniciar sesión muestra que no se pudo conectar', async () => {
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/login': () => {
        throw new TypeError('Failed to fetch');
      },
    });
    renderAt('/login');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await u.type(screen.getByLabelText('Contraseña'), 'secreta123');
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo conectar con el servidor.',
    );
    expect(window.location.pathname).toBe('/login');
  });

  it('si la sesión vence en medio del uso (dato 401 y refresh 401) vuelve al login', async () => {
    let refreshes = 0;
    mockApi({
      '/auth/refresh': () => (++refreshes === 1 ? [200, authOk] : [401, unauthorized()]),
      '/users/me': () => [401, unauthorized()],
      '/expenses/reports/monthly': () => [401, unauthorized()],
      '/habits': () => [401, unauthorized()],
      '/reminders': () => [401, unauthorized()],
    });
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  });
});

describe('registro', () => {
  it('envía la zona horaria del navegador y entra al Hub', async () => {
    const api = mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/register': () => [201, authOk],
      ...hubData,
    });
    renderAt('/register');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Nombre'), 'Ana');
    await u.type(screen.getByLabelText('Email'), 'ana@example.com');
    await u.type(screen.getByLabelText('Contraseña'), 'secreta123');
    await u.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
    const call = api.mock.calls.find(([url]) => String(url).endsWith('/auth/register'))!;
    expect(JSON.parse(String(call[1]!.body))).toMatchObject({
      name: 'Ana',
      email: 'ana@example.com',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });

  it('un dato inválido muestra el mensaje del servidor y no entra al Hub', async () => {
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/register': () => [
        400,
        {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'La contraseña debe tener al menos 8 caracteres.',
            details: [],
          },
        },
      ],
    });
    renderAt('/register');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Nombre'), 'Ana');
    await u.type(screen.getByLabelText('Email'), 'ana@example.com');
    await u.type(screen.getByLabelText('Contraseña'), 'corta');
    await u.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La contraseña debe tener al menos 8 caracteres.',
    );
    expect(screen.queryByRole('heading', { name: 'Resumen' })).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/register');
  });

  it('email duplicado muestra el error', async () => {
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/register': () => [
        409,
        {
          error: { code: 'CONFLICT', message: 'Ya existe una cuenta con ese email.', details: [] },
        },
      ],
    });
    renderAt('/register');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Nombre'), 'Ana');
    await u.type(screen.getByLabelText('Email'), 'ana@example.com');
    await u.type(screen.getByLabelText('Contraseña'), 'secreta123');
    await u.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ya existe una cuenta con ese email.',
    );
  });
});

describe('shell', () => {
  async function renderShell() {
    const api = mockApi({
      '/auth/refresh': () => [200, authOk],
      '/auth/logout': () => [204],
      ...hubData,
    });
    renderAt('/');
    await screen.findByRole('heading', { name: 'Resumen' });
    return { u: userEvent.setup(), api };
  }

  it('el menú mobile se abre y se cierra con Escape', async () => {
    const { u } = await renderShell();
    await u.click(screen.getByRole('button', { name: 'Abrir menú' }));
    expect(screen.getByRole('dialog', { name: 'Menú' })).toBeInTheDocument();
    await u.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument();
  });

  it('el menú mobile se cierra al tocar afuera', async () => {
    const { u } = await renderShell();
    await u.click(screen.getByRole('button', { name: 'Abrir menú' }));
    await u.click(screen.getByTestId('drawer-backdrop'));
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument();
  });

  it('navegar desde el menú mobile cierra el menú y cambia de sección', async () => {
    const { u } = await renderShell();
    await u.click(screen.getByRole('button', { name: 'Abrir menú' }));
    await u.click(
      within(screen.getByRole('dialog', { name: 'Menú' })).getByRole('link', { name: 'Gastos' }),
    );
    expect(await screen.findByRole('heading', { name: 'Gastos' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument();
  });

  it('si el servidor falla al cerrar sesión, igual vuelve al login sin errores sin manejar', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    try {
      const api = mockApi({
        '/auth/refresh': () => [200, authOk],
        '/auth/logout': () => [
          500,
          { error: { code: 'INTERNAL_ERROR', message: 'Error interno.', details: [] } },
        ],
        ...hubData,
      });
      renderAt('/');
      await screen.findByRole('heading', { name: 'Resumen' });
      await userEvent.setup().click(screen.getByRole('button', { name: 'Cerrar sesión' }));
      expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
      expect(window.location.pathname).toBe('/login');
      expect(api.mock.calls.filter(([url]) => String(url).endsWith('/auth/logout'))).toHaveLength(
        1,
      );
      // Deja correr las microtareas pendientes antes de mirar los rechazos sin manejar.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  it('cerrar sesión vuelve al login', async () => {
    const { u, api } = await renderShell();
    await u.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
    const logout = api.mock.calls.filter(([url]) => String(url).endsWith('/auth/logout'));
    expect(logout).toHaveLength(1);
    expect(logout[0]![1]!.method).toBe('POST');
    // Sin sesión, una ruta protegida vuelve a pedir el login.
    act(() => {
      window.history.pushState({}, '', '/habits');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
  });
});
