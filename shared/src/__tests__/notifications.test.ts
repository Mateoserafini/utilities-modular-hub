import { describe, expect, it } from 'vitest';
import {
  deleteSubscriptionInputSchema,
  pushSubscriptionInputSchema,
  testPushResponseSchema,
  vapidPublicKeyResponseSchema,
} from '../index';

const subscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc123',
  keys: { p256dh: 'BPublicKey', auth: 'authSecret' },
};

describe('pushSubscriptionInputSchema', () => {
  it('acepta la suscripción del navegador y descarta propiedades desconocidas', () => {
    expect(
      pushSubscriptionInputSchema.parse({ ...subscription, expirationTime: null, extra: 1 }),
    ).toEqual(subscription);
  });

  it('rechaza un endpoint que no es https', () => {
    for (const endpoint of ['http://push.example.com/x', 'no-es-url', 'ftp://push.example.com']) {
      expect(pushSubscriptionInputSchema.safeParse({ ...subscription, endpoint }).success).toBe(
        false,
      );
    }
  });

  it('exige las dos claves no vacías', () => {
    expect(pushSubscriptionInputSchema.safeParse({ endpoint: subscription.endpoint }).success).toBe(
      false,
    );
    expect(
      pushSubscriptionInputSchema.safeParse({
        ...subscription,
        keys: { p256dh: '', auth: 'x' },
      }).success,
    ).toBe(false);
    expect(
      pushSubscriptionInputSchema.safeParse({ ...subscription, keys: { p256dh: 'x' } }).success,
    ).toBe(false);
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
