import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '../../../../test/api-mock';
import { DevicesCard } from '../DevicesCard';
import { device, restorePushEnv, stubPushEnv } from './push-env';

const PHONE = device({
  id: '00000000-0000-4000-8000-0000000000d2',
  label: 'Chrome en Android',
  endpointHash: 'otro',
  lastSuccessAt: '2026-12-09T19:45:00.000Z',
});

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-09T20:00:00Z') }));
afterEach(() => {
  vi.useRealTimers();
  restorePushEnv();
});

function setup(initial = [device(), PHONE]) {
  const push = stubPushEnv({ permission: 'granted', subscribed: true });
  const state = { devices: initial, offline: false };
  const removed: string[] = [];
  mockApi({
    '/notifications/subscriptions': () => {
      if (state.offline) throw new TypeError('Failed to fetch');
      return [200, { data: state.devices }];
    },
    ...Object.fromEntries(
      initial.map((d) => [
        `/notifications/subscriptions/${d.id}`,
        () => {
          removed.push(d.id);
          state.devices = state.devices.filter((other) => other.id !== d.id);
          return [204] as [number];
        },
      ]),
    ),
  });
  const view = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DevicesCard timeZone="America/Argentina/Buenos_Aires" />
      </QueryClientProvider>,
    );
  return { push, state, removed, view, user: userEvent.setup() };
}

const row = (label: string) => screen.getByText(label).closest('li')!;

describe('Dispositivos de la cuenta (S2b)', () => {
  it('lista los dispositivos, marca este y muestra el último envío', async () => {
    setup().view();
    expect(
      screen.getByText('Los avisos llegan solo a los dispositivos de esta cuenta.'),
    ).toBeInTheDocument();
    await screen.findByText('Chrome en Android');
    expect(await within(row('Chrome en Windows')).findByText('Este dispositivo')).toBeInTheDocument();
    expect(row('Chrome en Windows')).toHaveTextContent('Todavía no se le envió ningún aviso.');
    expect(row('Chrome en Android')).not.toHaveTextContent('Este dispositivo');
    expect(row('Chrome en Android')).toHaveTextContent('Último aviso enviado: hoy a las 16:45.');
  });

  it('"Quitar" otro dispositivo lo borra por id sin tocar este navegador', async () => {
    const { push, removed, view, user } = setup();
    view();
    await user.click(await screen.findByRole('button', { name: 'Quitar Chrome en Android' }));
    await waitFor(() => expect(screen.queryByText('Chrome en Android')).not.toBeInTheDocument());
    expect(removed).toEqual([PHONE.id]);
    expect(push.subscription.unsubscribe).not.toHaveBeenCalled();
  });

  it('"Quitar" este dispositivo además cancela la suscripción del navegador', async () => {
    const { push, removed, view, user } = setup();
    view();
    await screen.findByText('Este dispositivo');
    await user.click(screen.getByRole('button', { name: 'Quitar Chrome en Windows' }));
    await waitFor(() => expect(screen.queryByText('Chrome en Windows')).not.toBeInTheDocument());
    expect(removed).toEqual([device().id]);
    expect(push.subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('sin dispositivos lo dice', async () => {
    setup([]).view();
    expect(
      await screen.findByText('Ningún dispositivo tiene los avisos activados en esta cuenta.'),
    ).toBeInTheDocument();
  });

  it('si no se puede cargar, ofrece Reintentar', async () => {
    const { state, view, user } = setup();
    state.offline = true;
    view();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos cargar tus dispositivos.',
    );
    state.offline = false;
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Chrome en Android')).toBeInTheDocument();
  });
});
