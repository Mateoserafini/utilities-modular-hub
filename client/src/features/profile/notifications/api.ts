import {
  testPushResponseSchema,
  vapidPublicKeyResponseSchema,
  type TestPushResult,
} from '@hub/shared';
import { apiRequest } from '../../../core/api/http';

export async function fetchVapidPublicKey(): Promise<string> {
  return (
    await apiRequest('/api/v1/notifications/vapid-public-key', {
      schema: vapidPublicKeyResponseSchema,
    })
  ).data.publicKey;
}

export async function saveSubscription(subscription: PushSubscriptionJSON): Promise<void> {
  await apiRequest('/api/v1/notifications/subscriptions', {
    method: 'POST',
    body: subscription,
  });
}

export async function deleteSubscription(endpoint: string): Promise<void> {
  await apiRequest('/api/v1/notifications/subscriptions', { method: 'DELETE', body: { endpoint } });
}

export async function sendTestNotification(): Promise<TestPushResult> {
  return (
    await apiRequest('/api/v1/notifications/test', {
      method: 'POST',
      schema: testPushResponseSchema,
    })
  ).data;
}
