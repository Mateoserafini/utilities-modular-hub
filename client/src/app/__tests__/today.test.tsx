import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { todayInTimeZone, type PublicUser, type Reminder } from '@hub/shared';
import { setAccessToken } from '../../core/api/http';
import { ME_KEY } from '../../features/profile/useMe';
import { authOk, emptyReport, meOk, mockApi, user as apiUser } from '../../test/api-mock';
import { App } from '../App';
import { AuthContext, type AuthContextValue } from '../auth/AuthProvider';
import { useToday } from '../useToday';

const TZ = 'America/Argentina/Buenos_Aires';
/** 23:59:30 del 30/11 en Buenos Aires (UTC-3). */
const BEFORE_MIDNIGHT = new Date('2026-12-01T02:59:30Z');

const reminder: Reminder = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Pagar patente',
  notes: null,
  date: '2026-11-30',
  time: null,
  recurrence: 'none',
  weekdays: null,
  notifyBeforeMinutes: 0,
  doneAt: null,
  completions: [],
};

const transaction = {
  id: '00000000-0000-4000-8000-000000000002',
  type: 'expense',
  amount: '100.00',
  currency: 'ARS',
  baseAmount: '100.00',
  baseCurrency: 'ARS',
  exchangeRate: '1.0000',
  exchangeRateSource: null,
  exchangeRateDetails: null,
  occurredAt: '2026-11-20',
  description: 'Verdulería',
  isRecurring: false,
  category: {
    id: '00000000-0000-4000-8000-000000000003',
    name: 'Comida',
    icon: 'utensils',
    color: '#0f766e',
    archived: false,
  },
};

let requests: string[];

function api() {
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk()],
    '/expenses/reports/monthly': (_b, _m, url) => {
      requests.push(`report ${url.searchParams.get('month')}`);
      return [200, emptyReport(url.searchParams.get('month')!)];
    },
    '/expenses/categories': () => [200, { data: [] }],
    '/expenses/transactions': (_b, _m, url) => {
      const month = url.searchParams.get('month')!;
      return [200, { data: month === '2026-11' ? [transaction] : [], meta: { month } }];
    },
    '/habits': () => {
      requests.push('habits');
      return [200, { data: [], meta: { date: todayInTimeZone(TZ) } }];
    },
    '/reminders': (_b, _m, url) => {
      requests.push(url.searchParams.has('from') ? 'reminders range' : 'reminders');
      return [200, { data: [reminder], meta: { today: todayInTimeZone(TZ) } }];
    },
  });
}

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  render(<App retry={false} />);
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
}

/** La pestaña sigue abierta y cruza la medianoche. */
const crossMidnight = () => act(() => vi.advanceTimersByTimeAsync(60_000));

/** La pestaña vuelve a verse al día siguiente (los timers estuvieron dormidos). */
async function comeBackNextDay() {
  await act(async () => {
    vi.setSystemTime(new Date('2026-12-01T15:00:00Z'));
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(100);
  });
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(BEFORE_MIDNIGHT);
  setAccessToken(null);
  requests = [];
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useToday', () => {
  function renderToday() {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(ME_KEY, meOk().data);
    const auth = {
      state: { status: 'authenticated', user: apiUser as PublicUser },
    } as AuthContextValue;
    return renderHook(() => useToday(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
          <AuthContext value={auth}>{children}</AuthContext>
        </QueryClientProvider>
      ),
    });
  }

  it('cambia a la medianoche de la zona del usuario y la vez siguiente también', async () => {
    const { result } = renderToday();
    expect(result.current).toBe('2026-11-30');
    await crossMidnight();
    expect(result.current).toBe('2026-12-01');
    await act(() => vi.advanceTimersByTimeAsync(24 * 3_600_000));
    expect(result.current).toBe('2026-12-02');
  });

  it('se actualiza cuando la pestaña vuelve a verse', async () => {
    const { result } = renderToday();
    await comeBackNextDay();
    expect(result.current).toBe('2026-12-01');
  });
});

describe('el cambio de día con la app abierta', () => {
  it('el Hub vuelve a pedir lo que depende de hoy', async () => {
    api();
    renderAt('/');
    await waitFor(() => expect(requests).toContain('report 2026-11'));
    await waitFor(() => expect(requests).toContain('reminders'));
    requests = [];
    await crossMidnight();
    await waitFor(() => expect(requests).toContain('report 2026-12'));
    expect(requests).toContain('habits');
    expect(requests).toContain('reminders');
  });

  it('Gastos pasa al mes nuevo y la fecha sin tocar del alta sigue a hoy, sin borrar lo escrito', async () => {
    api();
    const user = renderAt('/expenses?nuevo=1');
    const form = await screen.findByRole('form', { name: 'Nuevo movimiento' });
    await user.type(within(form).getByLabelText('Monto'), '123');
    expect(within(form).getByLabelText('Fecha')).toHaveValue('2026-11-30');
    await crossMidnight();
    expect(within(form).getByLabelText('Fecha')).toHaveValue('2026-12-01');
    expect(within(form).getByLabelText('Monto')).toHaveValue('123');
    expect(screen.getByText(/diciembre.*2026/i)).toBeInTheDocument();
  });

  it('al volver a la pestaña también se actualiza la fecha del alta', async () => {
    api();
    renderAt('/expenses?nuevo=1');
    const form = await screen.findByRole('form', { name: 'Nuevo movimiento' });
    await comeBackNextDay();
    expect(within(form).getByLabelText('Fecha')).toHaveValue('2026-12-01');
  });

  it('una fecha y un mes elegidos a mano no se pisan', async () => {
    api();
    const user = renderAt('/expenses?nuevo=1');
    const form = await screen.findByRole('form', { name: 'Nuevo movimiento' });
    const date = within(form).getByLabelText('Fecha');
    await user.clear(date);
    await user.type(date, '2026-11-15');
    await user.click(screen.getByRole('button', { name: 'Mes anterior' }));
    await crossMidnight();
    expect(date).toHaveValue('2026-11-15');
    expect(screen.getByText(/octubre.*2026/i)).toBeInTheDocument();
  });

  it('un movimiento en edición no desaparece al cambiar de mes; al cancelar se ve el mes nuevo', async () => {
    api();
    const user = renderAt('/expenses');
    await user.click(await screen.findByRole('button', { name: 'Editar Verdulería' }));
    const form = screen.getByRole('form', { name: 'Editar movimiento' });
    await user.type(within(form).getByLabelText('Descripción (opcional)'), ' del barrio');
    await crossMidnight();
    expect(screen.getByRole('form', { name: 'Editar movimiento' })).toBeInTheDocument();
    expect(within(form).getByLabelText('Descripción (opcional)')).toHaveValue(
      'Verdulería del barrio',
    );
    await user.click(within(form).getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByText(/diciembre.*2026/i)).toBeInTheDocument();
  });

  it('en la Lista, editar un recordatorio que pasa a "Vencidos" conserva lo escrito', async () => {
    api();
    const user = renderAt('/reminders');
    await user.click(await screen.findByRole('button', { name: 'Editar Pagar patente' }));
    const form = screen.getByRole('form', { name: 'Editar Pagar patente' });
    await user.type(within(form).getByLabelText('Título'), ' del auto');
    requests = [];
    await comeBackNextDay();
    await waitFor(() => expect(requests).toContain('reminders'));
    const after = screen.getByRole('form', { name: 'Editar Pagar patente' });
    expect(within(after).getByLabelText('Título')).toHaveValue('Pagar patente del auto');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(await screen.findByRole('region', { name: 'Vencidos' })).toBeInTheDocument();
  });

  it('en el calendario sin fecha en la URL, el alta a medio escribir no se pierde', async () => {
    api();
    const user = renderAt('/reminders?vista=mes');
    await user.click(await screen.findByRole('button', { name: 'Agregar para este día' }));
    const form = screen.getByRole('form', { name: 'Nuevo recordatorio' });
    await user.type(within(form).getByLabelText('Título'), 'Llamar');
    requests = [];
    await comeBackNextDay();
    await waitFor(() => expect(requests).toContain('reminders range'));
    const after = screen.getByRole('form', { name: 'Nuevo recordatorio' });
    expect(within(after).getByLabelText('Título')).toHaveValue('Llamar');
    expect(within(after).getByLabelText('Fecha')).toHaveValue('2026-11-30');
  });
});
