import { describe, expect, it } from 'vitest';
import {
  deleteSubscriptionInputSchema,
  isKnownPushEndpoint,
  notificationPreferencesSchema,
  pushSubscriptionInputSchema,
  testPushResponseSchema,
  updateNotificationPreferencesInputSchema,
  vapidPublicKeyResponseSchema,
} from '../index';

// Claves base64url válidas: 65 bytes (87 chars sin padding) y 16 bytes (22 chars sin padding).
const VALID_P256DH = 'B'.repeat(87);
const VALID_AUTH = 'A'.repeat(22);

const subscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
  keys: { p256dh: VALID_P256DH, auth: VALID_AUTH },
};

describe('pushSubscriptionInputSchema', () => {
  it('acepta la suscripción del navegador y descarta propiedades desconocidas', () => {
    expect(
      pushSubscriptionInputSchema.parse({ ...subscription, expirationTime: null, extra: 1 }),
    ).toEqual(subscription);
  });

  it('solo acepta endpoints de servicios de push conocidos (sin SSRF, puertos raros ni credenciales)', () => {
    for (const endpoint of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com:443/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/abc',
      'https://wns2-by3p.notify.windows.com/w/?token=abc',
    ]) {
      expect(pushSubscriptionInputSchema.safeParse({ ...subscription, endpoint }).success).toBe(
        true,
      );
      expect(isKnownPushEndpoint(endpoint)).toBe(true);
    }
    for (const endpoint of [
      'https://169.254.169.254/latest',
      'https://localhost/x',
      'https://push.example.com/x',
      'https://fcm.googleapis.com.evil.test/x',
      'https://fcm.googleapis.com@evil.com/x',
      'https://user:pass@fcm.googleapis.com/fcm/send/abc',
      'https://push.apple.com/x',
      'https://[::1]/x',
      'https://fcm.googleapis.com:8443/fcm/send/abc',
      `https://fcm.googleapis.com/fcm/send/${'a'.repeat(2040)}`,
    ]) {
      const result = pushSubscriptionInputSchema.safeParse({ ...subscription, endpoint });
      expect(result.success, endpoint).toBe(false);
    }
  });

  it('rechaza un endpoint que no es https', () => {
    for (const endpoint of ['http://push.example.com/x', 'no-es-url', 'ftp://push.example.com']) {
      expect(pushSubscriptionInputSchema.safeParse({ ...subscription, endpoint }).success).toBe(
        false,
      );
    }
  });

  it('exige p256dh (65 bytes base64url) y auth (16 bytes base64url) válidas', () => {
    // Con padding base64url válido también se acepta.
    expect(
      pushSubscriptionInputSchema.safeParse({
        ...subscription,
        keys: { p256dh: `${VALID_P256DH}=`, auth: `${VALID_AUTH}==` },
      }).success,
    ).toBe(true);

    expect(pushSubscriptionInputSchema.safeParse({ endpoint: subscription.endpoint }).success).toBe(
      false,
    );
    for (const keys of [
      { p256dh: '', auth: VALID_AUTH },
      { p256dh: VALID_P256DH },
      { p256dh: 'BPublicKey', auth: VALID_AUTH },
      { p256dh: VALID_P256DH, auth: 'authSecret' },
      { p256dh: 'B'.repeat(86), auth: VALID_AUTH }, // 64 bytes
      { p256dh: 'B'.repeat(88), auth: VALID_AUTH }, // 66 bytes
      { p256dh: VALID_P256DH, auth: 'A'.repeat(20) }, // 15 bytes
      { p256dh: VALID_P256DH, auth: 'A'.repeat(23) }, // 17 bytes
      { p256dh: `${'B'.repeat(86)}+`, auth: VALID_AUTH }, // carácter no base64url
      { p256dh: VALID_P256DH, auth: `${'A'.repeat(21)}/` }, // carácter no base64url
      { p256dh: 'B'.repeat(513), auth: VALID_AUTH },
      { p256dh: VALID_P256DH, auth: 'A'.repeat(513) },
    ]) {
      expect(pushSubscriptionInputSchema.safeParse({ ...subscription, keys }).success).toBe(false);
    }
  });
});

describe('deleteSubscriptionInputSchema', () => {
  it('pide un endpoint https', () => {
    expect(deleteSubscriptionInputSchema.parse({ endpoint: subscription.endpoint })).toEqual({
      endpoint: subscription.endpoint,
    });
    expect(deleteSubscriptionInputSchema.safeParse({}).success).toBe(false);
    expect(deleteSubscriptionInputSchema.safeParse({ endpoint: 'http://x.test' }).success).toBe(
      false,
    );
  });
});

describe('notificationPreferencesSchema y updateNotificationPreferencesInputSchema', () => {
  const validPrefs = {
    enabled: true,
    remindersEnabled: true,
    expensesNudgeEnabled: false,
    expensesNudgeTime: '21:00',
    habitsNudgeEnabled: false,
    habitsNudgeTime: '20:00',
    quietStart: null,
    quietEnd: null,
  };

  it('acepta preferencias válidas incluyendo horas borde 00:00 y 23:59', () => {
    expect(
      notificationPreferencesSchema.parse({
        ...validPrefs,
        expensesNudgeTime: '00:00',
        habitsNudgeTime: '23:59',
        quietStart: '23:00',
        quietEnd: '07:00',
      }),
    ).toMatchObject({
      expensesNudgeTime: '00:00',
      habitsNudgeTime: '23:59',
      quietStart: '23:00',
      quietEnd: '07:00',
    });
  });

  it('rechaza horas inválidas en preferencias', () => {
    for (const bad of ['24:00', '23:60', '9:00', '12:00:00', '']) {
      expect(
        notificationPreferencesSchema.safeParse({ ...validPrefs, expensesNudgeTime: bad }).success,
      ).toBe(false);
      expect(
        updateNotificationPreferencesInputSchema.safeParse({ habitsNudgeTime: bad }).success,
      ).toBe(false);
    }
  });

  it('updateNotificationPreferencesInputSchema rechaza objeto vacío o solo claves desconocidas y descarta extras', () => {
    expect(updateNotificationPreferencesInputSchema.safeParse({}).success).toBe(false);
    expect(updateNotificationPreferencesInputSchema.safeParse({ unknown: true }).success).toBe(
      false,
    );
    expect(
      updateNotificationPreferencesInputSchema.parse({
        quietStart: null,
        quietEnd: null,
        extra: 'ignorado',
      }),
    ).toEqual({ quietStart: null, quietEnd: null });
  });
});

describe('respuestas', () => {
  it('clave pública y resultado de la prueba', () => {
    expect(vapidPublicKeyResponseSchema.parse({ data: { publicKey: 'abc' } }).data.publicKey).toBe(
      'abc',
    );
    expect(testPushResponseSchema.parse({ data: { sent: 1, failed: 0 } }).data).toEqual({
      sent: 1,
      failed: 0,
    });
    expect(testPushResponseSchema.safeParse({ data: { sent: -1, failed: 0 } }).success).toBe(false);
  });
});
