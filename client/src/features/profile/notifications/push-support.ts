export type PushSupport =
  | { kind: 'unsupported' }
  /** iPhone/iPad fuera de la app instalada: Safari común no permite push. */
  | { kind: 'ios-not-installed' }
  | { kind: 'supported'; permission: NotificationPermission };

function isIos(): boolean {
  if (/iPad|iPhone|iPod/.test(navigator.userAgent)) return true;
  // Desde iPadOS 13 el iPad se presenta como un Mac con pantalla táctil.
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

function isInstalled(): boolean {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return (
    standalone ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches)
  );
}

export function detectPushSupport(): PushSupport {
  if (isIos() && !isInstalled()) return { kind: 'ios-not-installed' };
  if (
    !('serviceWorker' in navigator) ||
    !navigator.serviceWorker ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return { kind: 'unsupported' };
  }
  return { kind: 'supported', permission: Notification.permission };
}

/** La clave VAPID llega en base64url; `pushManager.subscribe` la pide como bytes. */
export function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url.padEnd(base64Url.length + ((4 - (base64Url.length % 4)) % 4), '=');
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
