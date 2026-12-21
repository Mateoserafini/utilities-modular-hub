import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Reminder } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { authOk, meOk, mockApi } from '../../../test/api-mock';

const TODAY = '2026-12-09';
const ID = '00000000-0000-4000-8000-000000000001';

let store: Reminder[];

function api() {
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk()],
    '/reminders': (body, method) => {
      if (method === 'POST') {
        const created = {
          ...(body as object),
          id: ID,
          doneAt: null,
          completions: [],
        } as unknown as Reminder;
        store.push(created);
        return [201, { data: created }];
      }
      return [200, { data: store, meta: { today: TODAY } }];
    },
    [`/reminders/${ID}`]: (body) => {
      Object.assign(store[0]!, body);
      return [200, { data: store[0] }];
    },
  });
}

function renderAt() {
  window.history.pushState({}, '', '/reminders');
  render(<App />);
  return userEvent.setup();
}

const bodyOf = (fetchMock: ReturnType<typeof api>, method: string) =>
  JSON.parse(
    String(
      fetchMock.mock.calls.find(
        ([url, init]) => /\/reminders(\/[^/]+)?$/.test(String(url)) && init?.method === method,
      )![1]!.body,
    ),
  ) as Record<string, unknown>;

beforeEach(() => {
  setAccessToken(null);
  store = [];
});

describe('Recordatorios: Aviso', () => {
  it('solo aparece con hora y ofrece las siete opciones, "A su hora" elegida', async () => {
    api();
    const u = renderAt();
    await screen.findByRole('form', { name: 'Nuevo recordatorio' });
    await u.click(screen.getByRole('button', { name: 'Más opciones' }));
    expect(screen.queryByLabelText('Aviso')).not.toBeInTheDocument();
    await u.type(screen.getByLabelText('Hora'), '18:30');
    const select = screen.getByLabelText('Aviso');
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([
      'Sin aviso',
      'A su hora',
      '5 min antes',
      '15 min antes',
      '30 min antes',
      '1 hora antes',
      '1 día antes',
    ]);
    expect(select).toHaveDisplayValue('A su hora');
    await u.clear(screen.getByLabelText('Hora'));
    expect(screen.queryByLabelText('Aviso')).not.toBeInTheDocument();
  });

  it.each([
    ['Sin aviso', null],
    ['5 min antes', 5],
    ['15 min antes', 15],
    ['30 min antes', 30],
    ['1 hora antes', 60],
    ['1 día antes', 1440],
  ])('elegir "%s" crea con notifyBeforeMinutes %s', async (label, minutes) => {
    const fetchMock = api();
    const u = renderAt();
    await screen.findByRole('form', { name: 'Nuevo recordatorio' });
    await u.type(screen.getByLabelText('Título'), 'Turno');
    await u.click(screen.getByRole('button', { name: 'Más opciones' }));
    await u.type(screen.getByLabelText('Fecha'), '2026-12-14');
    await u.type(screen.getByLabelText('Hora'), '18:30');
    await u.selectOptions(screen.getByLabelText('Aviso'), label);
    await u.click(screen.getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(screen.getByLabelText('Título')).toHaveValue(''));
    expect(bodyOf(fetchMock, 'POST').notifyBeforeMinutes).toBe(minutes);
  });

  it('al editar muestra el valor guardado y lo cambia con PATCH', async () => {
    store = [
      {
        id: ID,
        title: 'Turno',
        notes: null,
        date: TODAY,
        time: '09:30',
        recurrence: 'none',
        weekdays: null,
        notifyBeforeMinutes: 15,
        doneAt: null,
        completions: [],
      },
    ];
    const fetchMock = api();
    const u = renderAt();
    const today = await screen.findByRole('region', { name: 'Hoy' });
    await u.click(within(today).getByRole('button', { name: 'Editar Turno' }));
    const form = screen.getByRole('form', { name: 'Editar Turno' });
    expect(within(form).getByLabelText('Aviso')).toHaveDisplayValue('15 min antes');
    await u.selectOptions(within(form).getByLabelText('Aviso'), 'Sin aviso');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(screen.queryByRole('form', { name: /Editar/ })).toBeNull());
    expect(bodyOf(fetchMock, 'PATCH').notifyBeforeMinutes).toBeNull();
  });
});
