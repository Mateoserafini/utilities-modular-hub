import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import {
  authOk,
  defaultNotificationPreferences,
  meOk,
  mockApi,
} from '../../../test/api-mock';
import { device } from '../../profile/notifications/__tests__/push-env';

// Miércoles 9/12/2026, 16:00 en Buenos Aires.
const NOW = new Date('2026-12-09T19:00:00Z');
const TWO = [device(), device({ id: '00000000-0000-4000-8000-0000000000d2', endpointHash: 'b' })];
const PASSED = 'Ese momento ya pasó: no te va a llegar. Elegí otro aviso.';
const RECURRING_PASSED = 'El de hoy ya pasó; te avisamos desde el próximo.';
const MAY_MISS =
  'Ese momento pasó hace rato: puede que no te llegue. Elegí otro aviso u otra hora.';

beforeEach(() => {
  setAccessToken(null);
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

async function openForm({
  devices = TWO,
  prefs = {},
  timezone = 'America/Argentina/Buenos_Aires',
} = {}) {
  const posts: unknown[] = [];
  const api = mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk({ user: { timezone } })],
    '/notifications/subscriptions': () => [200, { data: devices }],
    '/notifications/preferences': () => [
      200,
      { data: { ...defaultNotificationPreferences.data, ...prefs } },
    ],
    '/reminders': (body, method) => {
      if (method === 'POST') {
        posts.push(body);
        return [
          201,
          { data: { ...(body as object), id: device().id, doneAt: null, completions: [] } },
        ];
      }
      return [200, { data: [], meta: { today: '2026-12-09' } }];
    },
  });
  window.history.pushState({}, '', '/reminders');
  render(<App />);
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const form = await screen.findByRole('form', { name: 'Nuevo recordatorio' });
  await user.click(within(form).getByRole('button', { name: 'Más opciones' }));
  const set = (label: string, value: string) =>
    fireEvent.change(within(form).getByLabelText(label), { target: { value } });
  const fill = (date: string, time: string, notify = '15', recurrence = 'none') => {
    set('Fecha', date);
    set('Hora', time);
    set('Aviso', notify);
    set('Se repite', recurrence);
  };
  return { api, form, user, set, fill, posts };
}

const preview = (text: string) => screen.findByText(text);

describe('Recordatorios: cuándo te avisamos (S2c)', () => {
  it('dice el momento y a cuántos dispositivos', async () => {
    const { fill } = await openForm();
    fill('2026-12-09', '17:00');
    expect(await preview('Te avisamos hoy a las 16:45, en 2 dispositivos.')).toBeInTheDocument();
  });

  it('con menos de 10 minutos de atraso todavía llega', async () => {
    const { fill } = await openForm({ devices: [device()] });
    fill('2026-12-09', '16:06');
    expect(
      await preview('Te avisamos en los próximos minutos, en 1 dispositivo.'),
    ).toBeInTheDocument();
  });

  it('de hace 9 minutos sale seguro; de hace 10 a 14, puede no llegar', async () => {
    const { fill, form, user, posts } = await openForm({ devices: [device()] });
    const SOON = 'Te avisamos en los próximos minutos, en 1 dispositivo.';
    // Aviso 15:51.
    fill('2026-12-09', '16:06');
    expect(await preview(SOON)).toBeInTheDocument();
    expect(screen.queryByText(MAY_MISS)).not.toBeInTheDocument();
    // Avisos 15:50 y 15:46.
    for (const time of ['16:05', '16:01']) {
      fill('2026-12-09', time);
      expect(await preview(MAY_MISS)).toBeInTheDocument();
      expect(screen.queryByText(/Te avisamos/)).not.toBeInTheDocument();
    }
    await user.type(within(form).getByLabelText('Título'), 'Justo');
    await user.click(within(form).getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(posts).toHaveLength(1));
  });

  it('único ya pasado: lo avisa antes de guardar y no bloquea el guardado', async () => {
    const { fill, form, user, posts } = await openForm();
    fill('2026-12-09', '16:00');
    expect(await preview(PASSED)).toBeInTheDocument();
    await user.type(within(form).getByLabelText('Título'), 'Tarde');
    await user.click(within(form).getByRole('button', { name: 'Agregar' }));
    await waitFor(() => expect(posts).toHaveLength(1));
  });

  it('recurrente con el de hoy pasado', async () => {
    const { fill } = await openForm();
    fill('2026-12-09', '10:00', '15', 'daily');
    expect(await preview(RECURRING_PASSED)).toBeInTheDocument();
    expect(
      await preview('El próximo: mañana a las 09:45, en 2 dispositivos.'),
    ).toBeInTheDocument();
  });

  it('1 día antes, y cruzando la medianoche', async () => {
    const { fill } = await openForm();
    fill('2026-12-10', '17:00', '1440');
    expect(await preview('Te avisamos hoy a las 17:00, en 2 dispositivos.')).toBeInTheDocument();
    fill('2026-12-10', '00:05', '15');
    expect(await preview('Te avisamos hoy a las 23:50, en 2 dispositivos.')).toBeInTheDocument();
  });

  it('usa la zona horaria del usuario, no la del navegador', async () => {
    // 16:00 en Buenos Aires son las 04:00 del jueves 10 en Tokio.
    const { fill } = await openForm({ timezone: 'Asia/Tokyo' });
    fill('2026-12-10', '03:00');
    expect(await preview(PASSED)).toBeInTheDocument();
    fill('2026-12-10', '05:00');
    expect(await preview('Te avisamos hoy a las 04:45, en 2 dispositivos.')).toBeInTheDocument();
  });

  it('se actualiza al pasar el tiempo, sin pedidos nuevos por cada cambio', async () => {
    const { api, fill } = await openForm();
    fill('2026-12-09', '16:30', '0');
    await preview('Te avisamos hoy a las 16:30, en 2 dispositivos.');
    fill('2026-12-09', '16:20', '0');
    await preview('Te avisamos hoy a las 16:20, en 2 dispositivos.');
    const gets = (path: string) =>
      api.mock.calls.filter(([url]) => String(url).endsWith(path)).length;
    expect(gets('/notifications/subscriptions')).toBe(1);
    expect(gets('/notifications/preferences')).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(36 * 60_000));
    expect(await preview(PASSED)).toBeInTheDocument();
  });

  it('sin dispositivos activos lo dice, con link a Perfil', async () => {
    const { fill, form } = await openForm({ devices: [] });
    fill('2026-12-09', '17:00');
    const link = await within(form).findByRole('link', { name: 'Perfil' });
    expect(link).toHaveAttribute('href', '/profile');
    expect(link.closest('p')).toHaveTextContent(
      'Ningún dispositivo de tu cuenta tiene los avisos activados: no te va a llegar. Activalos en Perfil.',
    );
    expect(screen.queryByText(/Te avisamos/)).not.toBeInTheDocument();
  });

  it.each([{ enabled: false }, { remindersEnabled: false }])(
    'con los avisos apagados lo dice (%o)',
    async (prefs) => {
      const { fill, form } = await openForm({ prefs });
      fill('2026-12-09', '17:00');
      const link = await within(form).findByRole('link', { name: 'Perfil' });
      expect(link.closest('p')).toHaveTextContent(
        'Tenés apagados los avisos de recordatorios: no te va a llegar. Prendelos en Perfil.',
      );
      expect(screen.queryByText(/Te avisamos/)).not.toBeInTheDocument();
    },
  );

  it('con "Sin aviso" no dice nada', async () => {
    const { fill } = await openForm();
    fill('2026-12-09', '17:00', 'none');
    expect(screen.queryByText(/Te avisamos|ya pasó/)).not.toBeInTheDocument();
  });
});
