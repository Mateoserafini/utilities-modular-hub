import {
  notificationPreferencesResponseSchema,
  pushDeviceListResponseSchema,
  testPushResponseSchema,
  vapidPublicKeyResponseSchema,
  type NotificationPreferences,
  type PushDevice,
  type TestPushResult,
  type UpdateNotificationPreferencesInput,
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

export async function fetchDevices(): Promise<PushDevice[]> {
  return (
    await apiRequest('/api/v1/notifications/subscriptions', { schema: pushDeviceListResponseSchema })
  ).data;
}

export async function removeDevice(id: string): Promise<void> {
  await apiRequest(`/api/v1/notifications/subscriptions/${id}`, { method: 'DELETE' });
}

export const PREFERENCES_KEY = ['notifications', 'preferences'];

export async function sendTestNotification(): Promise<TestPushResult> {
  return (
    await apiRequest('/api/v1/notifications/test', {
      method: 'POST',
      schema: testPushResponseSchema,
    })
  ).data;
}

export async function fetchNotificationPreferences(): Promise<NotificationPreferences> {
  return (
    await apiRequest('/api/v1/notifications/preferences', {
      schema: notificationPreferencesResponseSchema,
    })
  ).data;
}

export async function updateNotificationPreferences(
  input: UpdateNotificationPreferencesInput,
): Promise<NotificationPreferences> {
  return (
    await apiRequest('/api/v1/notifications/preferences', {
      method: 'PATCH',
      body: input,
      schema: notificationPreferencesResponseSchema,
    })
  ).data;
}
