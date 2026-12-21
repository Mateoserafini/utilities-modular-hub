import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { setAccessToken } from '../../core/api/http';
import { todayInTimeZone } from '@hub/shared';
import {
  authOk,
  defaultNotificationPreferences,
  emptyReport,
  internalError,
  meOk,
  mockApi,
} from '../../test/api-mock';
import { App } from '../App';

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

const desktopNav = () => screen.getByRole('navigation', { name: 'Principal' });
const findNav = () => screen.findByRole('navigation', { name: 'Principal' });
const month = todayInTimeZone('America/Argentina/Buenos_Aires').slice(0, 7);
const serverError = internalError();
const prefsRoute = {
  '/notifications/preferences': () => [200, defaultNotificationPreferences] as [number, unknown],
};

/** Lo que pide el Hub al montarse, además de los módulos. */
const hubData = {
  '/expenses/reports/monthly': () => [200, emptyReport(month)] as [number, unknown],
  '/habits': () => [200, { data: [], meta: { date: `${month}-01` } }] as [number, unknown],
  '/reminders': () => [200, { data: [], meta: { today: `${month}-01` } }] as [number, unknown],
};

beforeEach(() => {
  setAccessToken(null);
  document.documentElement.removeAttribute('data-theme');
});

describe('módulos activos', () => {
  it('el sidebar oculta los módulos desactivados', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk({ habits: false })],
      ...hubData,
    });
    renderAt('/');
    // Primero espera a que el sidebar esté renderizado con los módulos activos.
    expect(await within(await findNav()).findByRole('link', { name: 'Gastos' })).toBeInTheDocument();
    await waitFor(() =>
      expect(within(desktopNav()).queryByRole('link', { name: 'Hábitos' })).not.toBeInTheDocument(),
    );
    expect(within(desktopNav()).getByRole('link', { name: 'Gastos' })).toBeInTheDocument();
    expect(within(desktopNav()).getByRole('link', { name: 'Módulos' })).toBeInTheDocument();
  });

  it('entrar a un módulo desactivado redirige a Módulos', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk({ habits: false })],
      // Mientras no se conocen los módulos, la página de hábitos alcanza a pedir su lista.
      '/habits': hubData['/habits'],
    });
    renderAt('/habits');
    expect(await screen.findByRole('heading', { name: 'Módulos' })).toBeInTheDocument();
  });

  it('desactivar un módulo llama a la API y lo saca del sidebar', async () => {
    let habits = true;
    const api = mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk({ habits })],
      '/users/me/modules/habits': (body) => {
        habits = (body as { enabled: boolean }).enabled;
        return [200, meOk({ habits })];
      },
    });
    renderAt('/modules');
    const u = userEvent.setup();
    const sw = await screen.findByRole('switch', { name: 'Hábitos' });
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'));
    await u.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'false'));
    const call = api.mock.calls.find(([url]) => String(url).endsWith('/users/me/modules/habits'))!;
    expect(call[1]!.method).toBe('PATCH');
    expect(JSON.parse(String(call[1]!.body))).toEqual({ enabled: false });
    expect(within(desktopNav()).queryByRole('link', { name: 'Hábitos' })).not.toBeInTheDocument();
  });
});

describe('perfil', () => {
  it('se abre desde el pie del sidebar', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk()],
      ...prefsRoute,
      ...hubData,
    });
    renderAt('/');
    const u = userEvent.setup();
    const nav = await screen.findByRole('navigation', { name: 'Principal' });
    await u.click(await within(nav.parentElement!).findByRole('link', { name: 'Ana' }));
    expect(await screen.findByRole('heading', { name: 'Perfil' })).toBeInTheDocument();
  });

  it('guarda nombre, moneda, zona horaria y tema, y aplica el tema', async () => {
    const api = mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': (body, method) =>
        method === 'PATCH'
          ? [200, meOk({ user: body as Record<string, string> as never })]
          : [200, meOk()],
      ...prefsRoute,
    });
    renderAt('/profile');
    const u = userEvent.setup();
    const name = await screen.findByLabelText('Nombre');
    await waitFor(() => expect(name).toHaveValue('Ana'));
    await u.clear(name);
    await u.type(name, 'Ana María');
    await u.selectOptions(screen.getByLabelText('Moneda base'), 'USD');
    await u.selectOptions(screen.getByLabelText('Zona horaria'), 'Europe/Madrid');
    await u.click(screen.getByRole('radio', { name: 'Oscuro' }));
    await u.click(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Cambios guardados.');
    const call = api.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    expect(JSON.parse(String(call[1]!.body))).toEqual({
      name: 'Ana María',
      baseCurrency: 'USD',
      timezone: 'Europe/Madrid',
      theme: 'dark',
    });
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('muestra el mensaje que devuelve el servidor al rechazar el guardado', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': (_b, method) =>
        method === 'PATCH'
          ? [
              400,
              {
                error: {
                  code: 'VALIDATION_ERROR',
                  message: 'El nombre es obligatorio.',
                  details: [],
                },
              },
            ]
          : [200, meOk()],
      ...prefsRoute,
    });
    renderAt('/profile');
    const u = userEvent.setup();
    const name = await screen.findByLabelText('Nombre');
    await waitFor(() => expect(name).toHaveValue('Ana'));
    await u.clear(name);
    await u.type(name, 'x');
    await u.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('El nombre es obligatorio.');
  });

  it('si el servidor falla al guardar el perfil muestra su mensaje y no confirma', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': (_b, method) =>
        method === 'PATCH' ? [500, serverError] : [200, meOk()],
      ...prefsRoute,
    });
    renderAt('/profile');
    const u = userEvent.setup();
    const name = await screen.findByLabelText('Nombre');
    await waitFor(() => expect(name).toHaveValue('Ana'));
    await u.clear(name);
    await u.type(name, 'Ana María');
    await u.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno.');
    expect(screen.queryByText('Cambios guardados.')).not.toBeInTheDocument();
  });

  it('el tema guardado se aplica al cargar', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk({ user: { theme: 'dark' } })],
      ...hubData,
    });
    renderAt('/');
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
  });
});

describe('preferencias de compras en dólares', () => {
  it('guarda modo de pago e IIBB por separado del perfil', async () => {
    const api = mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': (body, method) =>
        method === 'PATCH' ? [200, meOk({ user: body as never })] : [200, meOk()],
      ...prefsRoute,
    });
    renderAt('/profile');
    const u = userEvent.setup();
    const form = await screen.findByRole('form', { name: 'Compras en dólares' });
    await u.click(within(form).getByRole('radio', { name: /Con dólares/ }));
    const iibb = within(form).getByLabelText('IIBB de tu provincia (%)');
    await u.clear(iibb);
    await u.type(iibb, '3,5');
    await u.click(within(form).getByRole('button', { name: 'Guardar preferencias' }));
    expect(await within(form).findByRole('status')).toHaveTextContent('Preferencias guardadas.');
    const call = api.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    expect(JSON.parse(String(call[1]!.body))).toEqual({
      cardPaymentMode: 'dollars',
      iibbRate: '3.50',
    });
  });

  it('si el servidor falla al guardar las preferencias muestra su mensaje y no confirma', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': (_b, method) =>
        method === 'PATCH' ? [500, serverError] : [200, meOk()],
      ...prefsRoute,
    });
    renderAt('/profile');
    const u = userEvent.setup();
    const form = await screen.findByRole('form', { name: 'Compras en dólares' });
    await u.click(within(form).getByRole('radio', { name: /Con dólares/ }));
    await u.click(within(form).getByRole('button', { name: 'Guardar preferencias' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Error interno.');
    expect(within(form).queryByText('Preferencias guardadas.')).not.toBeInTheDocument();
  });

  it('no se muestra si la moneda base no es ARS', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk({ user: { baseCurrency: 'USD' } })],
      ...prefsRoute,
    });
    renderAt('/profile');
    await screen.findByLabelText('Nombre');
    expect(screen.queryByRole('form', { name: 'Compras en dólares' })).not.toBeInTheDocument();
  });
});
