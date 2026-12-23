import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_HABIT_COLOR, type Habit } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { authOk, meOk, mockApi } from '../../../test/api-mock';

const habit: Habit = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Correr',
  groupName: null,
  icon: 'footprints',
  color: DEFAULT_HABIT_COLOR,
  frequencyType: 'weekdays',
  targetDays: [1, 2, 3, 4, 5],
  doneToday: false,
  week: [
    { date: '2026-12-05', done: false, target: false },
    { date: '2026-12-06', done: true, target: true },
    { date: '2026-12-09', done: false, target: true },
  ],
  currentStreak: 0,
  bestStreak: 0,
};

beforeEach(() => setAccessToken(null));

describe('hábitos: contraste de los días', () => {
  it('un día sin marcar lleva el borde del check de recordatorios; el que no toca sigue distinto', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk()],
      '/habits': () => [200, { data: [habit], meta: { date: '2026-12-09' } }],
    });
    window.history.pushState({}, '', '/habits');
    render(<App />);
    const card = await screen.findByRole('article', { name: 'Correr' });
    const day = (label: RegExp) => within(card).getByRole('button', { name: label });

    expect(day(/9 de diciembre: sin hacer$/)).toHaveClass('stock', 'border', 'border-ink-muted/70');
    const rest = day(/5 de diciembre: sin hacer \(no toca\)/);
    expect(rest).toBeDisabled();
    expect(rest).toHaveClass('border-dashed', 'border-edge');
    expect(rest).not.toHaveClass('border-ink-muted/70');
    expect(day(/6 de diciembre: hecho/)).not.toHaveClass('border-ink-muted/70');
  });
});
