import { useCallback, useEffect, useState } from 'react';

// Registra el service worker (solo existe en el build de producción) y detecta una versión nueva ya
// instalada y en espera. No recarga nada por su cuenta: solo update() lo hace, cuando la persona lo pide.
// (No usamos virtual:pwa-register porque exige la dependencia workbox-window.)
export function useServiceWorkerUpdate() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let cancelled = false;
    void navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        if (cancelled) return;
        if (registration.waiting && navigator.serviceWorker.controller) {
          setWaiting(registration.waiting);
        }
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          installing?.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              setWaiting(installing);
            }
          });
        });
      })
      .catch(() => {
        // Sin service worker la app sigue funcionando; solo no hay aviso de versión.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const update = useCallback(() => {
    navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), {
      once: true,
    });
    waiting?.postMessage({ type: 'SKIP_WAITING' });
  }, [waiting]);

  const dismiss = useCallback(() => setWaiting(null), []);

  return { needRefresh: waiting !== null, update, dismiss };
}
