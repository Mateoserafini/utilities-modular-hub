import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { setAccessToken } from '../../../core/api/http';
import { authOk, internalError, meOk, mockApi, user } from '../../../test/api-mock';
import {
  G,
  apiError,
  bodyOf,
  calls,
  detail,
  groupCalls,
  hubData,
  renderAt,
  session,
  summary,
} from './fixtures';

beforeEach(() => {
  setAccessToken(null);
  window.localStorage.clear();
});

const list = (data = [summary()]) => ({ '/groups': () => [200, { data }] as [number, unknown] });

describe('Grupos: mis grupos', () => {
  it('muestra cada grupo con mi saldo en palabras, por moneda', async () => {
    mockApi({
      ...session,
      ...list([
        summary({ net: { ARS: '1000.00', USD: '-10.50' } }),
        summary({
          id: '00000000-0000-4000-8000-000000000101',
          name: 'Casa',
          isAdmin: false,
          memberCount: 1,
          net: { ARS: '0.00', USD: '0.00' },
        }),
      ]),
    });
    renderAt('/groups');
    const trip = await screen.findByRole('link', { name: /Viaje a la costa/ });
    expect(trip).toHaveAttribute('href', `/groups/${G}`);
    expect(within(trip).getByText('Te deben $ 1.000,00')).toBeInTheDocument();
    expect(within(trip).getByText('Debés US$ 10,50')).toBeInTheDocument();
    expect(within(trip).queryByText('Estás al día')).not.toBeInTheDocument();
    expect(within(trip).getByText('3 personas · Administrás')).toBeInTheDocument();
    const home = screen.getByRole('link', { name: /Casa/ });
    expect(within(home).getByText('Estás al día')).toBeInTheDocument();
    expect(within(home).getByText('1 persona')).toBeInTheDocument();
  });

  it('sin grupos explica para qué sirven', async () => {
    mockApi({ ...session, ...list([]) });
    renderAt('/groups');
    expect(await screen.findByText(/Todavía no tenés grupos/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nuevo grupo' })).toBeInTheDocument();
  });

  it('crea un grupo y lo abre', async () => {
    const api = mockApi({
      ...session,
      '/groups': (_b, method) =>
        method === 'POST' ? [201, { data: detail({ name: 'Casa' }) }] : [200, { data: [] }],
      [`/groups/${G}`]: () => [200, { data: detail({ name: 'Casa' }) }],
      [`/groups/${G}/entries`]: () => [200, { data: [], meta: { nextCursor: null } }],
    });
    const { u } = renderAt('/groups');
    await u.click(await screen.findByRole('button', { name: 'Nuevo grupo' }));
    const form = screen.getByRole('form', { name: 'Nuevo grupo' });
    await u.type(within(form).getByLabelText('Nombre del grupo'), '  Casa  ');
    await u.click(within(form).getByRole('button', { name: 'Crear grupo' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Casa' })).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/groups/${G}`);
    expect(bodyOf(calls(api, 'POST', '/groups')[0]!)).toEqual({ name: 'Casa' });
  });

  it('un nombre vacío muestra el error y no llama a la API', async () => {
    const api = mockApi({ ...session, ...list([]) });
    const { u } = renderAt('/groups');
    await u.click(await screen.findByRole('button', { name: 'Nuevo grupo' }));
    const form = screen.getByRole('form', { name: 'Nuevo grupo' });
    await u.click(within(form).getByRole('button', { name: 'Crear grupo' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('El nombre es obligatorio.');
    expect(calls(api, 'POST', '/groups')).toHaveLength(0);
  });

  it('si no se pueden cargar, ofrece reintentar', async () => {
    let fail = true;
    mockApi({
      ...session,
      '/groups': () => (fail ? [500, internalError()] : [200, { data: [summary()] }]),
    });
    const { u } = renderAt('/groups');
    expect(await screen.findByText('No se pudieron cargar tus grupos.')).toBeInTheDocument();
    fail = false;
    await u.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('link', { name: /Viaje a la costa/ })).toBeInTheDocument();
  });

  it('muestra el mensaje del servidor si no se puede crear (409)', async () => {
    mockApi({
      ...session,
      '/groups': (_b, method) =>
        method === 'POST' ? [409, apiError('CONFLICT', 'No se pudo crear.')] : [200, { data: [] }],
    });
    const { u } = renderAt('/groups');
    await u.click(await screen.findByRole('button', { name: 'Nuevo grupo' }));
    const form = screen.getByRole('form', { name: 'Nuevo grupo' });
    await u.type(within(form).getByLabelText('Nombre del grupo'), 'Casa');
    await u.click(within(form).getByRole('button', { name: 'Crear grupo' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('No se pudo crear.');
  });
});

describe('Grupos: cuenta demo', () => {
  const demo = { ...user, demoExpiresAt: new Date(Date.now() + 3_600_000).toISOString() };

  it.each(['/groups', `/groups/${G}`])(
    '%s avisa que no está disponible, ofrece crear una cuenta y no pide nada de grupos',
    async (path) => {
      const api = mockApi({
        '/auth/refresh': () => [200, { data: { user: demo, accessToken: 'demo' } }],
        '/users/me': () => [200, meOk({ user: demo })],
        '/auth/logout': () => [204],
      });
      const { u } = renderAt(path);
      expect(await screen.findByText('No disponible en la cuenta demo')).toBeInTheDocument();
      expect(groupCalls(api)).toHaveLength(0);
      await u.click(within(screen.getByRole('main')).getByRole('button', { name: 'Crear cuenta' }));
      expect(await screen.findByRole('heading', { name: 'Crear cuenta' })).toBeInTheDocument();
      expect(window.location.pathname).toBe('/register');
      expect(groupCalls(api)).toHaveLength(0);
    },
  );
});

describe('Grupos: módulo', () => {
  it('está en el menú y en Módulos, separado de "Dividir gastos"', async () => {
    mockApi({ ...session });
    renderAt('/modules');
    expect(await screen.findByRole('switch', { name: 'Grupos' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('switch', { name: 'Dividir gastos' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Grupos' })[0]).toHaveAttribute('href', '/groups');
    expect(screen.getAllByRole('link', { name: 'Dividir gastos' })[0]).toHaveAttribute(
      'href',
      '/splits',
    );
  });

  it.each(['/groups', `/groups/${G}`])('con el módulo apagado, %s lleva a Módulos', async (path) => {
    const api = mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk({ groups: false })],
    });
    renderAt(path);
    expect(await screen.findByRole('heading', { name: 'Módulos' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Grupos' })).not.toBeInTheDocument();
    expect(groupCalls(api)).toHaveLength(0);
  });

  it('si es el único módulo activo, el Resumen lleva a Grupos en vez de decir que no hay', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [
        200,
        meOk({ expenses: false, habits: false, splits: false, payments: false, reminders: false }),
      ],
      // El Resumen pide lo de cada módulo mientras todavía no sabe cuáles están apagados.
      ...hubData,
    });
    renderAt('/');
    await waitFor(() =>
      expect(within(screen.getByRole('main')).getByRole('link', { name: 'Grupos' })).toHaveAttribute(
        'href',
        '/groups',
      ),
    );
    expect(screen.queryByText(/No tenés módulos activos/)).not.toBeInTheDocument();
  });
});
