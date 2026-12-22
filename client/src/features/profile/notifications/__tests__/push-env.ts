import { createHash } from 'node:crypto';
import type { PushDevice } from '@hub/shared';
import { vi } from 'vitest';

export interface PushEnvOptions {
  ios?: boolean;
  /** `navigator.standalone` (Safari de iOS). */
  standalone?: boolean;
  /** `matchMedia('(display-mode: standalone)')`. */
  displayModeStandalone?: boolean;
  permission?: NotificationPermission;
  /** Lo que responde `Notification.requestPermission()`. */
  requestResult?: NotificationPermission;
  subscribed?: boolean;
  /** Clave VAPID con la que se hizo la suscripción que ya existe en el navegador. */
  applicationServerKey?: Uint8Array;
  /** Sin service worker registrado (`getRegistration()` resuelve `undefined`). */
  noRegistration?: boolean;
  noServiceWorker?: boolean;
  noPushManager?: boolean;
  noNotification?: boolean;
}

export const ENDPOINT = 'https://fcm.googleapis.com/send/this-device';
/** Claves base64url válidas: 65 B (p256dh) y 16 B (auth), contrato MED-13. */
export const P256DH = 'B'.repeat(87);
export const AUTH = 'A'.repeat(22);

const navigatorKeys = ['serviceWorker', 'standalone', 'userAgent', 'platform', 'maxTouchPoints'];
const originals = new Map<string, PropertyDescriptor | undefined>();

function setNavigator(name: string, value: unknown) {
  if (!originals.has(name)) {
    originals.set(name, Object.getOwnPropertyDescriptor(navigator, name));
  }
  Object.defineProperty(navigator, name, { value, configurable: true });
}

/** Simula el navegador: Notification, PushManager, matchMedia y navigator.serviceWorker. */
export function stubPushEnv(options: PushEnvOptions = {}) {
  const subscription = {
    endpoint: ENDPOINT,
    options: { applicationServerKey: options.applicationServerKey ?? null },
    toJSON: () => ({
      endpoint: ENDPOINT,
      expirationTime: null,
      keys: { p256dh: P256DH, auth: AUTH },
    }),
    unsubscribe: vi.fn(async () => true),
  };
  let current: typeof subscription | null = options.subscribed ? subscription : null;
  const getSubscription = vi.fn(async () => current);
  const subscribe = vi.fn(async (init: PushSubscriptionOptionsInit) => {
    subscription.options.applicationServerKey = init.applicationServerKey as Uint8Array;
    current = subscription;
    return subscription;
  });
  subscription.unsubscribe.mockImplementation(async () => {
    current = null;
    return true;
  });
  const registration = { pushManager: { getSubscription, subscribe } };
  const getRegistration = vi.fn(async () => (options.noRegistration ? undefined : registration));

  const state = { permission: options.permission ?? 'default' };
  const requestPermission = vi.fn(async () => {
    state.permission = options.requestResult ?? 'granted';
    return state.permission;
  });
  if (!options.noNotification) {
    vi.stubGlobal('Notification', {
      get permission() {
        return state.permission;
      },
      requestPermission,
    });
  }
  if (!options.noPushManager) vi.stubGlobal('PushManager', class PushManager {});
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === '(display-mode: standalone)' && Boolean(options.displayModeStandalone),
      media: query,
    })),
  );
  if (!options.noServiceWorker) setNavigator('serviceWorker', { getRegistration });
  else setNavigator('serviceWorker', undefined);
  if (options.ios) {
    setNavigator(
      'userAgent',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
    );
    setNavigator('standalone', options.standalone ?? false);
  } else {
    setNavigator('standalone', undefined);
  }
  return { subscription, getSubscription, subscribe, getRegistration, requestPermission };
}

/** Cómo lista la API un dispositivo de la cuenta; por defecto, el de este navegador. */
export function device(overrides: Partial<PushDevice> = {}): PushDevice {
  return {
    id: '00000000-0000-4000-8000-0000000000d1',
    label: 'Chrome en Windows',
    createdAt: '2026-12-01T12:00:00.000Z',
    lastSuccessAt: null,
    endpointHash: createHash('sha256').update(ENDPOINT).digest('hex'),
    ...overrides,
  };
}

/** Deja `navigator` como estaba (los globales los restaura `vi.unstubAllGlobals`). */
export function restorePushEnv() {
  for (const name of navigatorKeys) {
    if (!originals.has(name)) continue;
    const original = originals.get(name);
    if (original) Object.defineProperty(navigator, name, original);
    else delete (navigator as unknown as Record<string, unknown>)[name];
  }
  originals.clear();
}
