import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_HABIT_COLOR, type Habit } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { authOk, meOk, mockApi } from '../../../test/api-mock';

const ID = '00000000-0000-4000-8000-000000000001';
// Miércoles 9 es hoy. El 5 y el 6 no tocan; el 6 quedó marcado de antes.
const week = (todayTarget: boolean, todayDone: boolean) => [
  { date: '2026-12-03', done: false, target: true },
  { date: '2026-12-04', done: false, target: true },
  { date: '2026-12-05', done: false, target: false },
  { date: '2026-12-06', done: true, target: false },
  { date: '2026-12-07', done: false, target: true },
  { date: '2026-12-08', done: false, target: true },
  { date: '2026-12-09', done: todayDone, target: todayTarget },
];

function api(todayTarget: boolean, todayDone = false) {
  const habit: Habit = {
    id: ID,
    name: 'Correr',
    groupName: null,
    icon: 'footprints',
    color: DEFAULT_HABIT_COLOR,
    frequencyType: 'weekdays',
    targetDays: [1, 2, 3, 4, 5],
    doneToday: todayDone,
    week: week(todayTarget, todayDone),
    currentStreak: 0,
    bestStreak: 0,
  };
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk()],
    '/habits': () => [200, { data: [habit], meta: { date: '2026-12-09' } }],
    [`/habits/${ID}/toggle`]: () => [200, { data: habit }],
  });
}

async function open() {
  window.history.pushState({}, '', '/habits');
  render(<App />);
  const card = await screen.findByRole('article', { name: 'Correr' });
  return { card, u: userEvent.setup() };
}

const toggles = (mock: ReturnType<typeof api>) =>
  mock.mock.calls.filter(([url]) => String(url).endsWith('/toggle'));

beforeEach(() => setAccessToken(null));

describe('hábitos: días que no tocan', () => {
  it('en la semana, un día que no toca y no está marcado no se puede marcar', async () => {
    const mock = api(true);
    const { card, u } = await open();
    const day = within(card).getByRole('button', {
      name: 'Correr, sábado 5 de diciembre: sin hacer (no toca)',
    });
    expect(day).toBeDisabled();
    await u.click(day);
    expect(toggles(mock)).toHaveLength(0);
  });

  it('en la semana, una marca vieja en un día que no toca se puede desmarcar', async () => {
    const mock = api(true);
    const { card, u } = await open();
    const day = within(card).getByRole('button', {
      name: 'Correr, domingo 6 de diciembre: hecho (no toca)',
    });
    expect(day).toBeEnabled();
    await u.click(day);
    await waitFor(() => expect(toggles(mock)).toHaveLength(1));
    expect(JSON.parse(String(toggles(mock)[0]![1]!.body))).toEqual({ date: '2026-12-06' });
  });

  it('si hoy no toca, el botón grande está deshabilitado y lo dice', async () => {
    const mock = api(false);
    const { card, u } = await open();
    const check = within(card).getByRole('button', { name: 'Correr no toca hoy' });
    expect(check).toBeDisabled();
    expect(within(card).getByText('Hoy no toca')).toBeInTheDocument();
    await u.click(check);
    expect(toggles(mock)).toHaveLength(0);
  });

  it('si hoy no toca pero ya estaba marcado, se puede desmarcar', async () => {
    const mock = api(false, true);
    const { card, u } = await open();
    await u.click(within(card).getByRole('button', { name: 'Desmarcar Correr de hoy' }));
    await waitFor(() => expect(toggles(mock)).toHaveLength(1));
  });

  it('si hoy toca, el botón grande y el día siguen marcando', async () => {
    const mock = api(true);
    const { card, u } = await open();
    expect(within(card).queryByText('Hoy no toca')).not.toBeInTheDocument();
    await u.click(within(card).getByRole('button', { name: 'Marcar Correr como hecho hoy' }));
    await waitFor(() => expect(toggles(mock)).toHaveLength(1));
  });
});
