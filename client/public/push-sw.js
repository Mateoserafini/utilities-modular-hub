// Manejadores de Web Push. El service worker que genera vite-plugin-pwa (sw.js) los carga con importScripts.
// Es JavaScript plano: se sirve tal cual desde public/ y no pasa por el bundler.
const ICON = '/icons/icon-192.png';
// Android pinta el badge solo con su transparencia: tiene que ser una silueta blanca.
const BADGE = '/icons/badge-96.png';

self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = parsed;
      } else if (typeof parsed === 'string') {
        data = { body: parsed };
      }
    } catch {
      data = { body: event.data.text() };
    }
  }
  const title = typeof data.title === 'string' && data.title ? data.title : 'Utilities Hub';
  const body = typeof data.body === 'string' ? data.body : '';
  const url = typeof data.url === 'string' && data.url ? data.url : '/';
  // Mismo tag: un reenvío reemplaza en vez de duplicar. `renotify` solo es válido con tag.
  const tag = typeof data.tag === 'string' ? data.tag : '';
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: ICON,
      badge: BADGE,
      data: { url },
      ...(tag ? { tag, renotify: true } : {}),
    }),
  );
});

// Solo rutas de esta app: una url de otro origen o malformada se ignora y cae en '/'.
function targetUrl(notification) {
  const fallback = new URL('/', self.location.origin).href;
  const requested = notification && notification.data ? notification.data.url : '/';
  if (typeof requested !== 'string' || !requested) return fallback;
  try {
    const url = new URL(requested, self.location.origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return fallback;
    return url.origin === self.location.origin ? url.href : fallback;
  } catch {
    return fallback;
  }
}

function isSameOriginClient(client) {
  try {
    return new URL(client.url).origin === self.location.origin;
  } catch {
    return false;
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = targetUrl(event.notification);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find(isSameOriginClient);
      if (!open) return self.clients.openWindow(target);
      if (open.url !== target && typeof open.navigate === 'function') {
        try {
          await open.navigate(target);
        } catch {
          // Algunos navegadores restringen navigate(): intentamos enfocar o abrir ventana.
          try {
            return await open.focus();
          } catch {
            return self.clients.openWindow(target);
          }
        }
      }
      try {
        return await open.focus();
      } catch {
        return self.clients.openWindow(target);
      }
    }),
  );
});
