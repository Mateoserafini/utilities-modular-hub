import { afterEach, describe, expect, it } from 'vitest';
import { detectPushSupport, urlBase64ToUint8Array } from '../push-support';
import { restorePushEnv, stubPushEnv } from './push-env';
import { vi } from 'vitest';

afterEach(() => {
  restorePushEnv();
  vi.unstubAllGlobals();
});

describe('detectPushSupport', () => {
  it('navegador con todo: soportado, con el permiso actual', () => {
    stubPushEnv({ permission: 'default' });
    expect(detectPushSupport()).toEqual({ kind: 'supported', permission: 'default' });
    restorePushEnv();
    stubPushEnv({ permission: 'granted' });
    expect(detectPushSupport()).toEqual({ kind: 'supported', permission: 'granted' });
    restorePushEnv();
    stubPushEnv({ permission: 'denied' });
    expect(detectPushSupport()).toEqual({ kind: 'supported', permission: 'denied' });
  });

  it('sin service worker, PushManager o Notification: no soportado', () => {
    for (const missing of [
      { noServiceWorker: true },
      { noPushManager: true },
      { noNotification: true },
    ]) {
      stubPushEnv(missing);
      expect(detectPushSupport(), JSON.stringify(missing)).toEqual({ kind: 'unsupported' });
      restorePushEnv();
      vi.unstubAllGlobals();
    }
  });

  it('iPhone sin instalar: pide instalar la app, aunque falten las APIs (Safari común)', () => {
    stubPushEnv({ ios: true, standalone: false, noPushManager: true, noNotification: true });
    expect(detectPushSupport()).toEqual({ kind: 'ios-not-installed' });
  });

  it('iPhone con la app instalada (standalone o display-mode) sigue el camino normal', () => {
    stubPushEnv({ ios: true, standalone: true });
    expect(detectPushSupport()).toEqual({ kind: 'supported', permission: 'default' });
    restorePushEnv();
    vi.unstubAllGlobals();
    stubPushEnv({ ios: true, standalone: false, displayModeStandalone: true });
    expect(detectPushSupport()).toEqual({ kind: 'supported', permission: 'default' });
  });

  it('iPad que se presenta como Mac (touch) también cuenta como iOS', () => {
    stubPushEnv({ standalone: false });
    Object.defineProperty(navigator, 'platform', { value: 'MacIntel', configurable: true });
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });
    try {
      expect(detectPushSupport()).toEqual({ kind: 'ios-not-installed' });
    } finally {
      delete (navigator as unknown as Record<string, unknown>).platform;
      delete (navigator as unknown as Record<string, unknown>).maxTouchPoints;
    }
  });
});

describe('urlBase64ToUint8Array', () => {
  it('decodifica base64url (con - y _, sin relleno) a bytes', () => {
    // "-__-" en base64url es "+//+" en base64: 0xfb 0xff 0xfe.
    expect(Array.from(urlBase64ToUint8Array('-__-'))).toEqual([0xfb, 0xff, 0xfe]);
    expect(Array.from(urlBase64ToUint8Array('SGVsbG8'))).toEqual([72, 101, 108, 108, 111]);
    expect(Array.from(urlBase64ToUint8Array('SGk='))).toEqual([72, 105]);
  });

  it('una clave VAPID de 65 bytes da 65 bytes', () => {
    const key = Buffer.alloc(65, 9).toString('base64url');
    const bytes = urlBase64ToUint8Array(key);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes).toHaveLength(65);
    expect(bytes.every((b) => b === 9)).toBe(true);
  });
});
