import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { mockApi } from '../../../../test/api-mock';
import { NotificationsSection } from '../NotificationsSection';
import { device, ENDPOINT, restorePushEnv, stubPushEnv } from './push-env';

const KEY = Buffer.alloc(65, 3);
const OTHER_DEVICE = device({ id: '00000000-0000-4000-8000-0000000000d2', endpointHash: 'otro' });
const FOREIGN =
  'Este dispositivo tenía los avisos activados en otra sesión o se desconectó de tu cuenta. Activalos acá para que lleguen a esta cuenta.';
const STALE =
  'Los avisos de este dispositivo quedaron desactualizados. Activalos de nuevo para que te lleguen.';
const UNKNOWN = 'No pudimos comprobar si los avisos están activos en este dispositivo.';
const OFF = 'Las notificaciones no están activas en este dispositivo.';

afterEach(() => {
  restorePushEnv();
  focusManager.setFocused(undefined);
});

/** Un server con la lista de dispositivos de la cuenta; anota lo que le mandan. */
function server(initial = [device()]) {
  const state = { devices: initial, offline: false, fail: 0 };
  const calls: [string, unknown][] = [];
  mockApi({
    '/notifications/vapid-public-key': () => [200, { data: { publicKey: KEY.toString('base64url') } }],
    '/notifications/subscriptions': (body, method) => {
      if (method === 'GET') {
        if (state.offline) throw new TypeError('Failed to fetch');
        return [200, { data: state.devices }];
      }
      calls.push([method, body]);
      if (state.fail) return [state.fail, { error: { code: 'X', message: 'Falló.', details: [] } }];
      if (method === 'DELETE') return [204];
      state.devices = [...state.devices, device()];
      return [201, { data: { id: device().id } }];
    },
  });
  return { state, calls };
}

function renderSection() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NotificationsSection />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const activateName = { name: 'Activar en este dispositivo' };
const testName = { name: 'Probar notificación' };
const subscribed = { permission: 'granted', subscribed: true, applicationServerKey: KEY } as const;

async function clickActivate(user: ReturnType<typeof userEvent.setup>) {
  const button = screen.getByRole('button', activateName);
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
}

describe('estado de este dispositivo (S2a)', () => {
  it('activo solo si el server lo confirma para esta cuenta', async () => {
    stubPushEnv(subscribed);
    server();
    renderSection();
    expect(await screen.findByRole('button', testName)).toBeInTheDocument();
    expect(screen.queryByRole('button', activateName)).not.toBeInTheDocument();
  });

  it('suscripción del navegador sin fila en la cuenta: no activo, lo explica y no la mueve sola', async () => {
    const push = stubPushEnv(subscribed);
    const { calls } = server([OTHER_DEVICE]);
    const user = renderSection();
    expect(await screen.findByText(FOREIGN)).toBeInTheDocument();
    expect(screen.queryByRole('button', testName)).not.toBeInTheDocument();
    expect(calls).toEqual([]);

    await clickActivate(user);
    expect(await screen.findByRole('button', testName)).toBeInTheDocument();
    expect(calls).toEqual([['POST', expect.objectContaining({ endpoint: ENDPOINT })]]);
    expect(push.subscribe).not.toHaveBeenCalled();
  });

  it('clave VAPID vieja: no activo; activar borra la vieja y se suscribe con la actual', async () => {
    const push = stubPushEnv({ ...subscribed, applicationServerKey: Buffer.alloc(65, 9) });
    const { calls } = server();
    const user = renderSection();
    expect(await screen.findByText(STALE)).toBeInTheDocument();
    expect(screen.queryByRole('button', testName)).not.toBeInTheDocument();

    await clickActivate(user);
    expect(await screen.findByRole('button', testName)).toBeInTheDocument();
    expect(push.subscription.unsubscribe).toHaveBeenCalledTimes(1);
    expect(push.subscribe).toHaveBeenCalledTimes(1);
    expect(calls.map(([method]) => method)).toEqual(['DELETE', 'POST']);
  });

  it('sin permiso, una suscripción no alcanza', async () => {
    stubPushEnv({ ...subscribed, permission: 'default' });
    server();
    renderSection();
    expect(await screen.findByText(OFF)).toBeInTheDocument();
    expect(screen.queryByRole('button', testName)).not.toBeInTheDocument();
  });

  it('error de red: estado desconocido con Reintentar, ni activo ni inactivo', async () => {
    stubPushEnv(subscribed);
    const { state } = server();
    state.offline = true;
    const user = renderSection();
    expect(await screen.findByRole('alert')).toHaveTextContent(UNKNOWN);
    expect(screen.queryByRole('button', testName)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', activateName)).not.toBeInTheDocument();
    state.offline = false;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('button', testName)).toBeInTheDocument();
  });

  it('vuelve a comprobar al recuperar el foco', async () => {
    stubPushEnv(subscribed);
    const { state } = server();
    renderSection();
    await screen.findByRole('button', testName);
    state.devices = [];
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    expect(await screen.findByText(FOREIGN)).toBeInTheDocument();
  });

  it('si falla activar, no destruye una suscripción que ya existía (puede ser de otra cuenta)', async () => {
    const push = stubPushEnv(subscribed);
    const { state } = server([]);
    state.fail = 409;
    const user = renderSection();
    await screen.findByText(FOREIGN);
    await clickActivate(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Llegaste al máximo de dispositivos; desactivá uno.',
    );
    expect(push.subscription.unsubscribe).not.toHaveBeenCalled();
  });
});
