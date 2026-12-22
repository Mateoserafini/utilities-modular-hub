import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { mockApi } from '../../../../test/api-mock';
import { NotificationsSection } from '../NotificationsSection';
import { restorePushEnv, stubPushEnv } from './push-env';

afterEach(restorePushEnv);

describe('NotificationsSection: tope de dispositivos (409)', () => {
  it('dice qué hacer y deshace la suscripción del navegador', async () => {
    const push = stubPushEnv();
    mockApi({
      '/notifications/vapid-public-key': () => [
        200,
        { data: { publicKey: Buffer.alloc(65, 3).toString('base64url') } },
      ],
      '/notifications/subscriptions': () => [
        409,
        { error: { code: 'CONFLICT', message: 'Conflicto.', details: [] } },
      ],
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NotificationsSection />
      </QueryClientProvider>,
    );
    const button = await screen.findByRole('button', { name: 'Activar en este dispositivo' });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.setup().click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Llegaste al máximo de dispositivos; desactivá uno.',
    );
    expect(push.subscription.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
