import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { todayInTimeZone, type Habit, type MonthlyReport } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../shared/api/http';
import { formatMoney } from '../../../shared/utils/money';
import { authOk, meOk, mockApi } from '../../../test/api-mock';

const today = todayInTimeZone('America/Argentina/Buenos_Aires');
const ars = (v: string) => formatMoney(v, 'ARS').replace(/\s/g, ' ');
const HID = '00000000-0000-4000-8000-000000000001';

const report: MonthlyReport = {
  month: today.slice(0, 7),
  currency: 'ARS',
  income: '500000.00',
  expense: '120000.00',
  balance: '380000.00',
  excludedCount: 0,
  byCategory: [],
};

let habits: Habit[];

function api(modules: { expenses?: boolean; habits?: boolean } = {}) {
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk(modules)],
    '/expenses/reports/monthly': () => [200, { data: report }],
    '/habits': () => [200, { data: habits, meta: { date: today } }],
    [`/habits/${HID}/toggle`]: () => {
      habits[0] = { ...habits[0]!, doneToday: true, currentStreak: 4 };
      return [200, { data: habits[0] }];
    },
  });
}

function renderHub() {
  window.history.pushState({}, '', '/');
  render(<App />);
  return userEvent.setup();
}

beforeEach(() => {
  setAccessToken(null);
  habits = [
    {
      id: HID,
      name: 'Leer',
      groupName: null,
      icon: 'book-open',
      color: '#0f766e',
      frequencyType: 'daily',
      targetDays: null,
      doneToday: false,
      week: Array.from({ length: 7 }, (_, i) => ({
        date: `2026-12-0${i + 1}`,
        done: false,
        target: true,
      })),
      currentStreak: 3,
      bestStreak: 5,
    },
  ];
});

describe('Hub', () => {
  it('muestra el balance del mes con acceso a cargar un movimiento', async () => {
    api();
    renderHub();
    const card = await screen.findByRole('region', { name: 'Gastos del mes' });
    expect(await within(card).findByText(ars('380000'))).toBeInTheDocument();
    expect(within(card).getByText(ars('500000'))).toBeInTheDocument();
    expect(within(card).getByText(ars('120000'))).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Nuevo movimiento' })).toHaveAttribute(
      'href',
      '/expenses?nuevo=1',
    );
  });

  it('lista los hábitos de hoy y permite marcarlos en un toque', async () => {
    api();
    const u = renderHub();
    const card = await screen.findByRole('region', { name: 'Hábitos de hoy' });
    const check = await within(card).findByRole('button', { name: 'Marcar Leer como hecho hoy' });
    expect(within(card).getByText('Racha: 3 días')).toBeInTheDocument();
    await u.click(check);
    await waitFor(() => expect(within(card).getByText('Racha: 4 días')).toBeInTheDocument());
    expect(within(card).getByText('1 de 1 hechos')).toBeInTheDocument();
  });

  it('solo muestra los hábitos que tocan hoy', async () => {
    habits.push({
      ...habits[0]!,
      id: '00000000-0000-4000-8000-000000000002',
      name: 'Gym',
      frequencyType: 'weekdays',
      targetDays: [1],
      week: habits[0]!.week.map((d, i) => ({ ...d, target: i !== 6 })),
    });
    api();
    renderHub();
    const card = await screen.findByRole('region', { name: 'Hábitos de hoy' });
    await within(card).findByText('Leer');
    expect(within(card).queryByText('Gym')).not.toBeInTheDocument();
  });

  it('oculta los bloques de módulos desactivados', async () => {
    api({ habits: false });
    renderHub();
    await screen.findByRole('region', { name: 'Gastos del mes' });
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Hábitos de hoy' })).not.toBeInTheDocument(),
    );
  });

  it('sin hábitos invita a crear el primero', async () => {
    habits = [];
    api();
    renderHub();
    const card = await screen.findByRole('region', { name: 'Hábitos de hoy' });
    expect(await within(card).findByRole('link', { name: 'Crear un hábito' })).toHaveAttribute(
      'href',
      '/habits',
    );
  });
});

describe('acción rápida', () => {
  it('"Nuevo movimiento" abre el compositor en Gastos', async () => {
    api();
    window.history.pushState({}, '', '/expenses?nuevo=1');
    render(<App />);
    expect(await screen.findByRole('form', { name: 'Nuevo movimiento' })).toBeInTheDocument();
  });

  it('el botón flotante ofrece cargar movimiento o ir a hábitos', async () => {
    api();
    const u = renderHub();
    await u.click(await screen.findByRole('button', { name: 'Acción rápida' }));
    const menu = screen.getByRole('menu', { name: 'Acción rápida' });
    expect(within(menu).getByRole('menuitem', { name: 'Nuevo movimiento' })).toHaveAttribute(
      'href',
      '/expenses?nuevo=1',
    );
    expect(within(menu).getByRole('menuitem', { name: 'Marcar hábitos' })).toHaveAttribute(
      'href',
      '/habits',
    );
    await u.keyboard('{Escape}');
    expect(screen.queryByRole('menu', { name: 'Acción rápida' })).not.toBeInTheDocument();
  });

  it('el botón flotante solo ofrece los módulos activos', async () => {
    api({ expenses: false });
    const u = renderHub();
    await screen.findByRole('region', { name: 'Hábitos de hoy' });
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Gastos del mes' })).not.toBeInTheDocument(),
    );
    await u.click(screen.getByRole('button', { name: 'Acción rápida' }));
    const menu = screen.getByRole('menu', { name: 'Acción rápida' });
    expect(
      within(menu).queryByRole('menuitem', { name: 'Nuevo movimiento' }),
    ).not.toBeInTheDocument();
  });
});
