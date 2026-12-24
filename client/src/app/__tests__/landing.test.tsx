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
const hubData = {
  '/users/me': () => [200, meOk()] as [number, unknown],
  '/expenses/reports/monthly': () => [200, emptyReport(month)] as [number, unknown],
  '/expenses/categories': () => [200, { data: [] }] as [number, unknown],
  '/expenses/transactions': () => [200, { data: [], meta: { month } }] as [number, unknown],
  '/habits': () => [200, { data: [], meta: { date: `${month}-01` } }] as [number, unknown],
  '/reminders': () => [200, { data: [], meta: { today: `${month}-01` } }] as [number, unknown],
};

const STEPS = [
  'Anotá tus gastos',
  'Marcá tus hábitos',
  'Recordatorios que te avisan',
  'Compartí gastos en Grupos',
  'Hacé las cuentas antes de pagar',
];

const anonymous = () => mockApi({ '/auth/refresh': () => [401, unauthorized()] });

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
    for (const name of STEPS) {
      expect(screen.getByRole('heading', { level: 3, name })).toBeInTheDocument();
    }
    expect(screen.getByRole('heading', { level: 2, name: 'Cómo empezar' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: 'Quién ve tus datos' })).toBeVisible();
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

  it('ofrece la demo al principio y en el cierre, con crear cuenta e iniciar sesión', async () => {
    anonymous();
    renderAt('/');
    await screen.findByRole('heading', { level: 1 });
    for (const name of ['Inicio', 'Miralo con tus propios ojos']) {
      const region = within(screen.getByRole('region', { name }));
      expect(region.getByRole('button', { name: 'Probar sin registrarte' })).toBeEnabled();
      expect(region.getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute(
        'href',
        '/register',
      );
      expect(region.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
        'href',
        '/login',
      );
    }
    expect(screen.getByRole('link', { name: 'Saltar al contenido' })).toHaveAttribute(
      'href',
      '#contenido',
    );
  });

  it('ordena los títulos: los 5 pasos, cómo empezar, quién ve tus datos y el cierre', async () => {
    anonymous();
    renderAt('/');
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getAllByRole('heading').map((h) => `${h.tagName} ${h.textContent}`)).toEqual([
      'H1 Tu plata, tus hábitos y tus pendientes en un solo lugar.',
      'H2 Así se usa',
      ...STEPS.map((s) => `H3 ${s}`),
      'H2 Cómo empezar',
      'H3 Probá o creá tu cuenta',
      'H3 Elegí qué usar',
      'H3 Sumala al celular',
      'H2 Quién ve tus datos',
      'H2 Miralo con tus propios ojos',
    ]);
  });

  it('dice que en Grupos se comparten los datos del grupo', async () => {
    anonymous();
    renderAt('/');
    await screen.findByRole('heading', { level: 1 });
    const trust = within(screen.getByRole('region', { name: 'Quién ve tus datos' }));
    expect(trust.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Tus gastos, hábitos y recordatorios los ve solo tu cuenta.',
      'En Grupos, quienes están en el grupo comparten sus gastos, pagos y saldos.',
      'Las calculadoras no guardan nada de lo que cargás.',
      'Si te olvidás la contraseña, la recuperás por email.',
    ]);
    expect(screen.queryByText('Cada cuenta ve solo sus propios datos.')).not.toBeInTheDocument();
  });

  it('las capturas tienen texto alternativo y tamaño fijo, y cargan diferidas salvo la primera', async () => {
    anonymous();
    renderAt('/');
    await screen.findByRole('heading', { level: 1 });
    const shots = within(screen.getByRole('main')).getAllByRole('img');
    expect(shots).toHaveLength(7);
    for (const [index, img] of shots.entries()) {
      expect(img.getAttribute('alt')!.length).toBeGreaterThan(20);
      expect(Number(img.getAttribute('width'))).toBeGreaterThan(0);
      expect(Number(img.getAttribute('height'))).toBeGreaterThan(0);
      expect(img.getAttribute('src')).toMatch(/^\/landing\/[a-z-]+-light-\d+\.webp$/);
      expect(img.getAttribute('srcset')).toMatch(/-light-\d+\.webp \d+w, .*-light-\d+\.webp \d+w$/);
      expect(img).toHaveAttribute('sizes');
      expect(img.getAttribute('loading')).toBe(index === 0 ? null : 'lazy');
    }
  });

  it('las capturas siguen el tema de la app', async () => {
    anonymous();
    renderAt('/');
    await screen.findByRole('heading', { level: 1 });
    const sources = () =>
      within(screen.getByRole('main'))
        .getAllByRole('img')
        .map((img) => `${img.getAttribute('src')} ${img.getAttribute('srcset')}`);
    act(() => {
      document.documentElement.dataset.theme = 'dark';
    });
    await waitFor(() => expect(sources().every((s) => s.includes('-dark-'))).toBe(true));
    expect(sources().some((s) => s.includes('-light-'))).toBe(false);
    act(() => {
      document.documentElement.dataset.theme = 'light';
    });
    await waitFor(() => expect(sources().every((s) => s.includes('-light-'))).toBe(true));
  });
});
