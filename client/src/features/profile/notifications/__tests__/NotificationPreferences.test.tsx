import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import type { NotificationPreferences } from '@hub/shared';
import { setAccessToken } from '../../../../core/api/http';
import { mockApi } from '../../../../test/api-mock';
import { NotificationPreferencesForm } from '../NotificationPreferencesForm';

const PATH = '/notifications/preferences';
const DEFAULTS: NotificationPreferences = {
  enabled: true,
  remindersEnabled: true,
  expensesNudgeEnabled: false,
  expensesNudgeTime: '21:00',
  habitsNudgeEnabled: false,
  habitsNudgeTime: '20:00',
  quietStart: null,
  quietEnd: null,
};

afterEach(() => setAccessToken(null));

function renderForm() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <NotificationPreferencesForm />
    </QueryClientProvider>,
  );
}

const form = () => screen.findByRole('form', { name: 'Qué avisos recibir' });

describe('NotificationPreferencesForm', () => {
  it('carga los valores por defecto con los textos de CU-18', async () => {
    mockApi({ [PATH]: () => [200, { data: DEFAULTS }] });
    renderForm();
    await form();
    expect(screen.getByRole('switch', { name: 'Recibir avisos' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Recordatorios' })).toBeChecked();
    expect(screen.getByRole('switch', { name: '¿Gastaste algo hoy?' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'Hábitos pendientes' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'Horario silencioso' })).not.toBeChecked();
    expect(screen.getByLabelText('Hora de ¿Gastaste algo hoy?')).toHaveValue('21:00');
    expect(screen.getByLabelText('Hora de Hábitos pendientes')).toHaveValue('20:00');
    expect(screen.queryByLabelText('Desde')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Guardar avisos' })).toBeInTheDocument();
    expect(screen.queryByText('Avisos guardados.')).not.toBeInTheDocument();
  });

  it('guarda el PATCH con los valores editados y muestra el éxito', async () => {
    const user = userEvent.setup();
    let body: unknown;
    mockApi({
      [PATH]: (b, method) => {
        if (method === 'PATCH') {
          body = b;
          return [200, { data: { ...DEFAULTS, ...(b as object) } }];
        }
        return [200, { data: DEFAULTS }];
      },
    });
    renderForm();
    await form();
    await user.click(screen.getByRole('switch', { name: '¿Gastaste algo hoy?' }));
    await user.click(screen.getByRole('switch', { name: 'Recordatorios' }));
    await user.click(screen.getByRole('switch', { name: 'Horario silencioso' }));
    await user.type(screen.getByLabelText('Desde'), '23:00');
    await user.type(screen.getByLabelText('Hasta'), '08:00');
    await user.click(screen.getByRole('button', { name: 'Guardar avisos' }));
    expect(await screen.findByText('Avisos guardados.')).toBeInTheDocument();
    expect(body).toEqual({
      ...DEFAULTS,
      remindersEnabled: false,
      expensesNudgeEnabled: true,
      quietStart: '23:00',
      quietEnd: '08:00',
    });
  });

  it('apagar el horario silencioso envía null en ambos extremos', async () => {
    const user = userEvent.setup();
    let body: unknown;
    mockApi({
      [PATH]: (b, method) => {
        if (method === 'PATCH') {
          body = b;
          return [200, { data: b }];
        }
        return [200, { data: { ...DEFAULTS, quietStart: '22:00', quietEnd: '07:00' } }];
      },
    });
    renderForm();
    await form();
    expect(screen.getByLabelText('Desde')).toHaveValue('22:00');
    await user.click(screen.getByRole('switch', { name: 'Horario silencioso' }));
    await user.click(screen.getByRole('button', { name: 'Guardar avisos' }));
    await screen.findByText('Avisos guardados.');
    expect(body).toMatchObject({ quietStart: null, quietEnd: null });
  });

  it('muestra el mensaje 400 del servidor y no el éxito', async () => {
    const user = userEvent.setup();
    const message = 'Completá el inicio y el fin del horario silencioso.';
    mockApi({
      [PATH]: (_b, method) =>
        method === 'PATCH'
          ? [400, { error: { code: 'VALIDATION_ERROR', message, details: [] } }]
          : [200, { data: DEFAULTS }],
    });
    renderForm();
    await form();
    await user.click(screen.getByRole('button', { name: 'Guardar avisos' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText('Avisos guardados.')).not.toBeInTheDocument();
  });

  it('si no se pueden cargar, lo dice y no muestra el formulario', async () => {
    mockApi({ [PATH]: () => [500, { error: { code: 'INTERNAL_ERROR', message: 'x', details: [] } }] });
    renderForm();
    await waitFor(() =>
      expect(screen.getByText('No se pudieron cargar tus avisos.')).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('apagar el interruptor general "Recibir avisos" guarda enabled: false (TST-065)', async () => {
    const user = userEvent.setup();
    let body: unknown;
    mockApi({
      [PATH]: (b, method) => {
        if (method === 'PATCH') {
          body = b;
          return [200, { data: { ...DEFAULTS, ...(b as object) } }];
        }
        return [200, { data: DEFAULTS }];
      },
    });
    renderForm();
    await form();
    await user.click(screen.getByRole('switch', { name: 'Recibir avisos' }));
    await user.click(screen.getByRole('button', { name: 'Guardar avisos' }));
    expect(await screen.findByText('Avisos guardados.')).toBeInTheDocument();
    expect(body).toMatchObject({ enabled: false });
  });

  it('valida horario silencioso incompleto o con extremos iguales sin llamar a la API (MED-20 / TST-065)', async () => {
    const user = userEvent.setup();
    const fetchMock = mockApi({ [PATH]: () => [200, { data: DEFAULTS }] });
    renderForm();
    await form();
    await user.click(screen.getByRole('switch', { name: 'Horario silencioso' }));
    await user.type(screen.getByLabelText('Desde'), '22:00');
    await user.click(screen.getByRole('button', { name: 'Guardar avisos' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Completá el inicio y el fin del horario silencioso.',
    );
    expect(screen.getByLabelText('Desde')).toHaveValue('22:00');

    await user.type(screen.getByLabelText('Hasta'), '22:00');
    await user.click(screen.getByRole('button', { name: 'Guardar avisos' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'El inicio y el fin del horario silencioso tienen que ser distintos.',
    );
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(false);
  });

  it('si falla la red al guardar muestra error y conserva el estado editado (TST-065)', async () => {
    const user = userEvent.setup();
    mockApi({
      [PATH]: (_b, method) => {
        if (method === 'PATCH') throw new TypeError('Failed to fetch');
        return [200, { data: DEFAULTS }];
      },
    });
    renderForm();
    await form();
    await user.click(screen.getByRole('switch', { name: '¿Gastaste algo hoy?' }));
    await user.click(screen.getByRole('button', { name: 'Guardar avisos' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo conectar con el servidor.',
    );
    expect(screen.getByRole('switch', { name: '¿Gastaste algo hoy?' })).toBeChecked();
  });
});
