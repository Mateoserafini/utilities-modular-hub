import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Habit } from '@hub/shared';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { authOk, emptyReport, internalError, meOk, mockApi } from '../../../test/api-mock';

const HID = '00000000-0000-4000-8000-000000000001';
const habit: Habit = {
  id: HID,
  name: 'Leer',
  groupName: null,
  icon: 'book-open',
  color: '#1d786e',
  frequencyType: 'daily',
  targetDays: null,
  doneToday: false,
  week: [{ date: '2026-12-09', done: false, target: true }],
  currentStreak: 0,
  bestStreak: 0,
};

beforeEach(() => setAccessToken(null));

function api() {
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk({ expenses: false, reminders: false })],
    // El Hub asume los módulos activos hasta que llega /me y pide igual el resumen.
    '/expenses/reports/monthly': () => [200, emptyReport('2026-12')],
    '/reminders': () => [200, { data: [], meta: { today: '2026-12-09' } }],
    '/habits': () => [200, { data: [habit], meta: { date: '2026-12-09' } }],
    [`/habits/${HID}/toggle`]: () => [500, internalError('No se pudo marcar.')],
    [`/habits/${HID}`]: () => [500, internalError('No se pudo borrar.')],
  });
}

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  render(<App retry={false} />);
  return userEvent.setup();
}

describe('errores de hábitos (CLI-024)', () => {
  it('el Hub muestra el error al marcar un hábito', async () => {
    api();
    const user = renderAt('/');
    const section = await screen.findByRole('region', { name: 'Hábitos de hoy' });
    await user.click(
      await within(section).findByRole('button', { name: 'Marcar Leer como hecho hoy' }),
    );
    expect(await within(section).findByRole('alert')).toHaveTextContent('No se pudo marcar.');
  });

  it('el error de borrado se limpia al cancelar y al reabrir', async () => {
    api();
    const user = renderAt('/habits');
    await user.click(await screen.findByRole('button', { name: 'Eliminar Leer' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo borrar.');
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Eliminar Leer' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
