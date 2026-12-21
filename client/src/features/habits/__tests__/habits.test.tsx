import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_HABIT_COLOR, type Habit } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { authOk, internalError, meOk, mockApi } from '../../../test/api-mock';

const TODAY = '2026-12-09';
const days = [
  '2026-12-03',
  '2026-12-04',
  '2026-12-05',
  '2026-12-06',
  '2026-12-07',
  '2026-12-08',
  TODAY,
];

function habit(partial: Partial<Habit> & Pick<Habit, 'id' | 'name'>): Habit {
  return {
    groupName: null,
    icon: 'book-open',
    color: DEFAULT_HABIT_COLOR,
    frequencyType: 'daily',
    targetDays: null,
    doneToday: false,
    week: days.map((date) => ({ date, done: false, target: true })),
    currentStreak: 0,
    bestStreak: 0,
    ...partial,
  };
}

const ID1 = '00000000-0000-4000-8000-000000000001';
const ID2 = '00000000-0000-4000-8000-000000000002';
let store: Habit[];

function api(extra: Record<string, (b: unknown, m: string) => [number, unknown?]> = {}) {
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk()],
    '/habits': (body, method) => {
      if (method === 'POST') {
        const created = habit({ id: ID2, ...(body as Partial<Habit> & { name: string }) });
        store.push(created);
        return [201, { data: created }];
      }
      return [200, { data: store, meta: { date: TODAY } }];
    },
    [`/habits/${ID1}/toggle`]: (body) => {
      const date = (body as { date?: string }).date ?? TODAY;
      const h = store[0]!;
      const day = h.week.find((d) => d.date === date)!;
      day.done = !day.done;
      h.doneToday = h.week.at(-1)!.done;
      h.currentStreak = h.doneToday ? 1 : 0;
      h.bestStreak = Math.max(h.bestStreak, h.currentStreak);
      return [200, { data: h }];
    },
    ...extra,
  });
}

function renderAt(path = '/habits') {
  window.history.pushState({}, '', path);
  render(<App />);
  return userEvent.setup();
}

beforeEach(() => {
  setAccessToken(null);
  store = [habit({ id: ID1, name: 'Leer', groupName: 'Estudio', currentStreak: 2, bestStreak: 5 })];
});

describe('hábitos', () => {
  it('lista hábitos con grupo, racha actual y mejor racha', async () => {
    api();
    renderAt();
    const card = await screen.findByRole('article', { name: 'Leer' });
    expect(within(card).getByText('Estudio')).toBeInTheDocument();
    expect(within(card).getByText('Racha: 2 días')).toBeInTheDocument();
    expect(within(card).getByText('Mejor: 5')).toBeInTheDocument();
  });

  it('el check de hoy se marca en un toque', async () => {
    const fetchMock = api();
    const u = renderAt();
    const check = await screen.findByRole('button', { name: 'Marcar Leer como hecho hoy' });
    expect(check).toHaveAttribute('aria-pressed', 'false');
    await u.click(check);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Desmarcar Leer de hoy' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
    const call = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith(`/habits/${ID1}/toggle`),
    )!;
    expect(call[1]!.method).toBe('POST');
    expect(JSON.parse(String(call[1]!.body))).toEqual({});
  });

  it('se puede tildar un día anterior desde la matriz semanal', async () => {
    const fetchMock = api();
    const u = renderAt();
    const card = await screen.findByRole('article', { name: 'Leer' });
    const day = within(card).getByRole('button', { name: /^Leer, lunes 7 de diciembre/ });
    await u.click(day);
    await waitFor(() => expect(day).toHaveAttribute('aria-pressed', 'true'));
    const call = fetchMock.mock.calls.find(([url]) => String(url).endsWith('/toggle'))!;
    expect(JSON.parse(String(call[1]!.body))).toEqual({ date: '2026-12-07' });
  });

  it('crea un hábito diario', async () => {
    const fetchMock = api();
    const u = renderAt();
    await screen.findByRole('article', { name: 'Leer' });
    await u.click(screen.getByRole('button', { name: 'Nuevo hábito' }));
    const form = screen.getByRole('form', { name: 'Nuevo hábito' });
    await u.type(within(form).getByLabelText('Nombre'), 'Meditar');
    await u.type(within(form).getByLabelText('Grupo (opcional)'), 'Salud');
    await u.click(within(form).getByRole('radio', { name: 'Ícono Estudio' }));
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByRole('article', { name: 'Meditar' })).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(
      ([url, init]) => init?.method === 'POST' && String(url).endsWith('/habits'),
    )!;
    expect(JSON.parse(String(call[1]!.body))).toEqual({
      name: 'Meditar',
      groupName: 'Salud',
      icon: 'brain',
      color: DEFAULT_HABIT_COLOR,
      frequencyType: 'daily',
      targetDays: null,
    });
  });

  it('crea un hábito en días específicos', async () => {
    const fetchMock = api();
    const u = renderAt();
    await screen.findByRole('article', { name: 'Leer' });
    await u.click(screen.getByRole('button', { name: 'Nuevo hábito' }));
    const form = screen.getByRole('form', { name: 'Nuevo hábito' });
    await u.type(within(form).getByLabelText('Nombre'), 'Gimnasio');
    await u.click(within(form).getByRole('radio', { name: 'Días específicos' }));
    await u.click(within(form).getByRole('checkbox', { name: 'Lunes' }));
    await u.click(within(form).getByRole('checkbox', { name: 'Viernes' }));
    await u.click(within(form).getByRole('checkbox', { name: 'Miércoles' }));
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await screen.findByRole('article', { name: 'Gimnasio' });
    const call = fetchMock.mock.calls.find(
      ([url, init]) => init?.method === 'POST' && String(url).endsWith('/habits'),
    )!;
    expect(JSON.parse(String(call[1]!.body))).toMatchObject({
      frequencyType: 'weekdays',
      targetDays: [1, 3, 5],
    });
  });

  it('días específicos sin días marcados muestra error', async () => {
    const fetchMock = api();
    const u = renderAt();
    await screen.findByRole('article', { name: 'Leer' });
    await u.click(screen.getByRole('button', { name: 'Nuevo hábito' }));
    const form = screen.getByRole('form', { name: 'Nuevo hábito' });
    await u.type(within(form).getByLabelText('Nombre'), 'Gimnasio');
    await u.click(within(form).getByRole('radio', { name: 'Días específicos' }));
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Elegí al menos un día.');
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) => init?.method === 'POST' && String(url).endsWith('/habits'),
      ),
    ).toBe(false);
  });

  it('edita un hábito', async () => {
    const fetchMock = api({
      [`/habits/${ID1}`]: (body) => {
        Object.assign(store[0]!, body);
        return [200, { data: store[0] }];
      },
    });
    const u = renderAt();
    await u.click(await screen.findByRole('button', { name: 'Editar Leer' }));
    const form = screen.getByRole('form', { name: 'Editar Leer' });
    const name = within(form).getByLabelText('Nombre');
    await u.clear(name);
    await u.type(name, 'Leer 20 min');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByRole('article', { name: 'Leer 20 min' })).toBeInTheDocument();
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    expect(JSON.parse(String(call[1]!.body))).toMatchObject({ name: 'Leer 20 min' });
  });

  it('eliminar (archiva) un hábito con historial: pide confirmación, llama al DELETE y avisa el resultado', async () => {
    const fetchMock = api({
      [`/habits/${ID1}`]: () => {
        store = [];
        return [200, { data: { id: ID1, result: 'archived' } }];
      },
    });
    const u = renderAt();
    await u.click(await screen.findByRole('button', { name: 'Eliminar Leer' }));
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
    await u.click(screen.getByRole('button', { name: 'Confirmar' }));
    const del = fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE');
    expect(del).toHaveLength(1);
    expect(String(del[0]![0])).toMatch(new RegExp(`/habits/${ID1}$`));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Leer quedó archivado: se conserva su historial.',
    );
    await waitFor(() =>
      expect(screen.queryByRole('article', { name: 'Leer' })).not.toBeInTheDocument(),
    );
  });

  it('un nombre vacío muestra el error y no llama a la API', async () => {
    const fetchMock = api();
    const u = renderAt();
    await screen.findByRole('article', { name: 'Leer' });
    await u.click(screen.getByRole('button', { name: 'Nuevo hábito' }));
    const form = screen.getByRole('form', { name: 'Nuevo hábito' });
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('El nombre es obligatorio.');
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) => init?.method === 'POST' && String(url).endsWith('/habits'),
      ),
    ).toBe(false);
  });

  it('cancelar la eliminación conserva el hábito y no llama a la API', async () => {
    const fetchMock = api();
    const u = renderAt();
    await u.click(await screen.findByRole('button', { name: 'Eliminar Leer' }));
    await u.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('article', { name: 'Leer' })).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  });

  it('si el servidor falla al marcar hoy, muestra el error y el hábito sigue sin marcar', async () => {
    api({
      [`/habits/${ID1}/toggle`]: () => [500, internalError()],
    });
    const u = renderAt();
    const card = await screen.findByRole('article', { name: 'Leer' });
    await u.click(within(card).getByRole('button', { name: 'Marcar Leer como hecho hoy' }));
    expect(await within(card).findByRole('alert')).toHaveTextContent('Error interno.');
    expect(within(card).getByRole('button', { name: 'Marcar Leer como hecho hoy' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('sin hábitos muestra un estado vacío', async () => {
    store = [];
    api();
    renderAt();
    expect(
      await screen.findByText('Todavía no tenés hábitos. Creá el primero.'),
    ).toBeInTheDocument();
  });

  it('se recupera tras un corte de red al tildar un hábito (TST-063)', async () => {
    let fail = true;
    api({
      [`/habits/${ID1}/toggle`]: () => {
        if (fail) throw new TypeError('Failed to fetch');
        const h = store[0]!;
        h.week.at(-1)!.done = true;
        h.doneToday = true;
        h.currentStreak = 3;
        return [200, { data: h }];
      },
    });
    const u = renderAt();
    const card = await screen.findByRole('article', { name: 'Leer' });
    await u.click(within(card).getByRole('button', { name: 'Marcar Leer como hecho hoy' }));
    expect(await within(card).findByRole('alert')).toHaveTextContent(
      'No se pudo conectar con el servidor.',
    );

    fail = false;
    await u.click(within(card).getByRole('button', { name: 'Marcar Leer como hecho hoy' }));
    await waitFor(() =>
      expect(within(card).getByRole('button', { name: 'Desmarcar Leer de hoy' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
  });
});
