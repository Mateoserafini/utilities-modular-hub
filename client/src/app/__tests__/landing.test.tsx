import { render, screen, within } from '@testing-library/react';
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
const hubData = {
  '/users/me': () => [200, meOk()] as [number, unknown],
  '/expenses/reports/monthly': () => [200, emptyReport(month)] as [number, unknown],
  '/expenses/categories': () => [200, { data: [] }] as [number, unknown],
  '/expenses/transactions': () => [200, { data: [], meta: { month } }] as [number, unknown],
  '/habits': () => [200, { data: [], meta: { date: `${month}-01` } }] as [number, unknown],
  '/reminders': () => [200, { data: [], meta: { today: `${month}-01` } }] as [number, unknown],
};

beforeEach(() => setAccessToken(null));

describe('landing pública', () => {
  it('sin sesión, / muestra la landing con ambos CTA y sin ir al login', async () => {
    const api = mockApi({ '/auth/refresh': () => [401, unauthorized()] });
    renderAt('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: /en un solo lugar/ }),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
    const hero = screen.getByRole('region', { name: 'Inicio' });
    expect(within(hero).getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute(
      'href',
      '/register',
    );
    expect(within(hero).getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
      'href',
      '/login',
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    // Solo se pide el refresh de sesión: la landing no hace otros pedidos.
    expect(api.mock.calls.map(([url]) => String(url))).toEqual([
      expect.stringMatching(/\/auth\/refresh$/),
    ]);
  });

  it('describe cada módulo, la instalación y las garantías', async () => {
    mockApi({ '/auth/refresh': () => [401, unauthorized()] });
    renderAt('/');
    await screen.findByRole('heading', { level: 1 });
    for (const name of ['Gastos', 'Hábitos', 'Recordatorios', 'Dividir gastos', 'Cómo pagar']) {
      expect(screen.getByRole('heading', { level: 3, name })).toBeInTheDocument();
    }
    expect(screen.getByRole('heading', { level: 2, name: 'Usala en el celular' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: 'Tus datos son tuyos' })).toBeVisible();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(
      within(screen.getByRole('contentinfo')).getByRole('link', { name: 'Iniciar sesión' }),
    ).toHaveAttribute('href', '/login');
  });

  it('los CTA llevan a registro y a login', async () => {
    mockApi({ '/auth/refresh': () => [401, unauthorized()] });
    renderAt('/');
    const u = userEvent.setup();
    const hero = within(await screen.findByRole('region', { name: 'Inicio' }));
    await u.click(hero.getByRole('link', { name: 'Crear cuenta' }));
    expect(await screen.findByRole('heading', { name: 'Crear cuenta' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/register');
  });

  it('con sesión, / muestra el Hub y no la landing', async () => {
    mockApi({ '/auth/refresh': () => [200, authOk], ...hubData });
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Inicio' })).not.toBeInTheDocument();
  });

  it('sin sesión, una ruta privada sigue yendo al login', async () => {
    mockApi({ '/auth/refresh': () => [401, unauthorized()] });
    renderAt('/habits');
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  });

  it('login y registro ofrecen volver al inicio', async () => {
    mockApi({ '/auth/refresh': () => [401, unauthorized()] });
    renderAt('/login');
    expect(await screen.findByRole('link', { name: 'Volver al inicio' })).toHaveAttribute(
      'href',
      '/',
    );
  });
});
