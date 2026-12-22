import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { todayInTimeZone, type Habit, type MonthlyReport } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { formatMoney } from '../../../core/utils/money';
import { authOk, internalError, meOk, mockApi } from '../../../test/api-mock';

const today = todayInTimeZone('America/Argentina/Buenos_Aires');
const ars = (v: string) => formatMoney(v, 'ARS').replace(/\s/g, ' ');
const HID = '00000000-0000-4000-8000-000000000001';

const baseReport = (): MonthlyReport => ({
  month: today.slice(0, 7),
  currency: 'ARS',
  income: '500000.00',
  expense: '120000.00',
  balance: '380000.00',
  excludedCount: 0,
  otherCurrencies: [],
  byCategory: [],
});

const serverError = internalError();

/** Los 7 días que terminan en `end` (el último es "hoy" del usuario). */
function weekEnding(end: string) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${end}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - (6 - i));
    return { date: d.toISOString().slice(0, 10), done: false, target: true };
  });
}

let report: MonthlyReport;
let habits: Habit[];
let reportStatus: number;
let habitsStatus: number;

function api(
  modules: {
    expenses?: boolean;
    habits?: boolean;
    reminders?: boolean;
    splits?: boolean;
    payments?: boolean;
  } = {},
) {
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk(modules)],
    '/expenses/reports/monthly': () =>
      reportStatus === 200 ? [200, { data: report }] : [reportStatus, serverError],
    '/expenses/categories': () => [200, { data: [] }],
    '/expenses/transactions': () => [200, { data: [], meta: { month: today.slice(0, 7) } }],
    '/habits': () =>
      habitsStatus === 200
        ? [200, { data: habits, meta: { date: today } }]
        : [habitsStatus, serverError],
    '/reminders': () => [200, { data: [], meta: { today } }],
    [`/habits/${HID}/toggle`]: () => {
      habits[0] = { ...habits[0]!, doneToday: true, currentStreak: 4 };
      return [200, { data: habits[0] }];
    },
  });
}

function renderHub(retry: number | false = 1) {
  window.history.pushState({}, '', '/');
  render(<App retry={retry} />);
  return userEvent.setup();
}

beforeEach(() => {
  setAccessToken(null);
  report = baseReport();
  reportStatus = 200;
  habitsStatus = 200;
  habits = [
    {
      id: HID,
      name: 'Leer',
      groupName: null,
      icon: 'book-open',
      color: '#1d786e',
      frequencyType: 'daily',
      targetDays: null,
      doneToday: false,
      week: weekEnding(today),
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
      week: weekEnding(today).map((d, i) => ({ ...d, target: i !== 6 })),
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
    expect(screen.getByRole('region', { name: 'Gastos del mes' })).toBeInTheDocument();
  });

  it('si falla el resumen, Gastos del mes muestra el error y Hábitos sigue funcionando', async () => {
    reportStatus = 500;
    api();
    renderHub(false);
    const gastos = await screen.findByRole('region', { name: 'Gastos del mes' });
    expect(await within(gastos).findByText('No se pudo cargar el resumen.')).toBeInTheDocument();
    expect(within(gastos).getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    const card = screen.getByRole('region', { name: 'Hábitos de hoy' });
    expect(await within(card).findByText('Leer')).toBeInTheDocument();
  });

  it('si fallan los hábitos, Hábitos de hoy muestra el error y Gastos sigue funcionando', async () => {
    habitsStatus = 500;
    api();
    renderHub(false);
    const card = await screen.findByRole('region', { name: 'Hábitos de hoy' });
    expect(await within(card).findByText('No se pudieron cargar.')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    const gastos = screen.getByRole('region', { name: 'Gastos del mes' });
    expect(await within(gastos).findByText(ars('380000'))).toBeInTheDocument();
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

const noModules = {
  expenses: false,
  habits: false,
  reminders: false,
  splits: false,
  payments: false,
  groups: false,
};

describe('Hub: estado vacío y accesos a las calculadoras', () => {
  it('con solo Dividir gastos activo no dice que no hay módulos y ofrece el acceso', async () => {
    api({ ...noModules, splits: true });
    renderHub();
    const shortcuts = await screen.findByRole('region', { name: 'Calculadoras' });
    expect(within(shortcuts).getByRole('link', { name: /^Dividir gastos/ })).toHaveAttribute(
      'href',
      '/splits',
    );
    // Mientras carga /users/me los módulos figuran activos: esperar al estado definitivo.
    await waitFor(() =>
      expect(
        within(shortcuts).queryByRole('link', { name: /^Cómo pagar/ }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.queryByText(/No tenés módulos activos/)).not.toBeInTheDocument();
  });

  it('con solo Cómo pagar activo ofrece su acceso', async () => {
    api({ ...noModules, payments: true });
    renderHub();
    const shortcuts = await screen.findByRole('region', { name: 'Calculadoras' });
    expect(within(shortcuts).getByRole('link', { name: /^Cómo pagar/ })).toHaveAttribute(
      'href',
      '/payments',
    );
    await waitFor(() =>
      expect(
        within(shortcuts).queryByRole('link', { name: /^Dividir gastos/ }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.queryByText(/No tenés módulos activos/)).not.toBeInTheDocument();
  });

  it('con solo Recordatorios activo tampoco muestra el estado vacío', async () => {
    api({ ...noModules, reminders: true });
    renderHub();
    await screen.findByRole('region', { name: 'Recordatorios de hoy' });
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Calculadoras' })).not.toBeInTheDocument(),
    );
    expect(screen.queryByText(/No tenés módulos activos/)).not.toBeInTheDocument();
  });

  it('sin ningún módulo activo se mantiene el estado vacío', async () => {
    api(noModules);
    renderHub();
    expect(await screen.findByText(/No tenés módulos activos/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Activá uno' })).toHaveAttribute('href', '/modules');
    expect(screen.queryByRole('region', { name: 'Calculadoras' })).not.toBeInTheDocument();
  });
});

describe('Hub: montos completos', () => {
  it('el balance y los totales muestran el monto entero, con title y sin truncar', async () => {
    report = {
      ...baseReport(),
      income: '987654321.00',
      expense: '12.00',
      balance: '987654309.00',
    };
    api();
    renderHub();
    const card = await screen.findByRole('region', { name: 'Gastos del mes' });
    const balance = await within(card).findByText(ars('987654309'));
    expect(balance).toHaveAttribute('title', formatMoney('987654309', 'ARS'));
    expect(balance.className).not.toMatch(/truncate/);
    expect(balance.className).toMatch(/break-words|wrap-anywhere/);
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
