// Manejadores de Web Push. El service worker que genera vite-plugin-pwa (sw.js) los carga con importScripts.
// Es JavaScript plano: se sirve tal cual desde public/ y no pasa por el bundler.
const ICON = '/icons/icon-192.png';

self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json() ?? {};
    } catch {
      data = { body: event.data.text() };
    }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Utilities Hub', {
      body: data.body || '',
      icon: ICON,
      badge: ICON,
      data: { url: data.url || '/' },
    }),
  );
});

// Solo rutas de esta app: una url de otro origen se ignora.
function targetUrl(notification) {
  const requested = (notification.data && notification.data.url) || '/';
  const url = new URL(requested, self.location.origin);
  return url.origin === self.location.origin ? url.href : new URL('/', self.location.origin).href;
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = targetUrl(event.notification);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (!open) return self.clients.openWindow(target);
      if ('navigate' in open) await open.navigate(target);
      return open.focus();
    }),
  );
});
