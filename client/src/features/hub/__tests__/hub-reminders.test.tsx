import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Reminder } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { authOk, emptyReport, meOk, mockApi } from '../../../test/api-mock';

const TODAY = '2026-12-09';
const ID1 = '00000000-0000-4000-8000-000000000001';
const ID2 = '00000000-0000-4000-8000-000000000002';

function reminder(partial: Partial<Reminder> & Pick<Reminder, 'id' | 'title'>): Reminder {
  return {
    notes: null,
    date: null,
    time: null,
    recurrence: 'none',
    weekdays: null,
    notifyBeforeMinutes: 0,
    doneAt: null,
    completions: [],
    ...partial,
  };
}

let store: Reminder[];

function api(modules: { reminders?: boolean } = {}) {
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [
      200,
      meOk({
        expenses: false,
        habits: false,
        splits: false,
        payments: false,
        groups: false,
        ...modules,
      }),
    ],
    '/expenses/reports/monthly': () => [200, emptyReport(TODAY.slice(0, 7))],
    // Mientras carga /users/me los módulos figuran activos y el Hub pide todo.
    '/habits': () => [200, { data: [], meta: { date: TODAY } }],
    '/reminders': () => [200, { data: store, meta: { today: TODAY } }],
    [`/reminders/${ID1}/complete`]: () => {
      store[0] = { ...store[0]!, doneAt: '2026-12-09T12:00:00.000Z' };
      return [200, { data: store[0] }];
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
  store = [
    reminder({ id: ID1, title: 'Turno médico', date: TODAY, time: '09:30' }),
    reminder({ id: ID2, title: 'Pagar patente', date: '2026-12-01' }),
    reminder({ id: '00000000-0000-4000-8000-000000000003', title: 'Mañana', date: '2026-12-10' }),
  ];
});

describe('Hub: Recordatorios de hoy', () => {
  it('lista los de hoy, cuenta los vencidos y enlaza a la pantalla', async () => {
    api();
    renderHub();
    const card = await screen.findByRole('region', { name: 'Recordatorios de hoy' });
    expect(await within(card).findByText('Turno médico')).toBeInTheDocument();
    expect(within(card).queryByText('Mañana')).not.toBeInTheDocument();
    expect(within(card).queryByText('Pagar patente')).not.toBeInTheDocument();
    expect(within(card).getByRole('link', { name: '1 vencido' })).toHaveAttribute(
      'href',
      '/reminders',
    );
    expect(within(card).getByRole('link', { name: 'Ver recordatorios' })).toHaveAttribute(
      'href',
      '/reminders',
    );
  });

  it('el check de un toque tacha el recordatorio de hoy', async () => {
    api();
    const u = renderHub();
    const card = await screen.findByRole('region', { name: 'Recordatorios de hoy' });
    await u.click(
      await within(card).findByRole('button', { name: 'Marcar Turno médico como hecho' }),
    );
    await waitFor(() =>
      expect(within(card).getByRole('button', { name: 'Desmarcar Turno médico' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
    expect(within(card).getByText('1 de 1 hechos')).toBeInTheDocument();
  });

  it('sin nada para hoy lo dice', async () => {
    store = [];
    api();
    renderHub();
    const card = await screen.findByRole('region', { name: 'Recordatorios de hoy' });
    expect(await within(card).findByText('Todavía no tenés recordatorios.')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Crear un recordatorio' })).toBeInTheDocument();
  });

  it('con el módulo desactivado no hay bloque', async () => {
    api({ reminders: false });
    renderHub();
    await screen.findByText('No tenés módulos activos.');
    expect(screen.queryByRole('region', { name: 'Recordatorios de hoy' })).not.toBeInTheDocument();
  });
});
