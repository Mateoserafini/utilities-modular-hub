import { useCallback, useEffect, useRef, useState } from 'react';

const UPDATE_CHECK_THROTTLE_MS = 60_000;

// Registra el service worker (solo existe en el build de producción) y detecta una versión nueva ya
// instalada y en espera. No recarga nada por su cuenta: solo update() lo hace, cuando la persona lo pide.
// (No usamos virtual:pwa-register porque exige la dependencia workbox-window.)
export function useServiceWorkerUpdate() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [updating, setUpdating] = useState(false);
  const reloadingRef = useRef(false);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    let cancelled = false;
    let reg: ServiceWorkerRegistration | null = null;
    let trackedInstalling: ServiceWorker | null = null;
    let lastUpdateCheck = Date.now();

    const onInstallingStateChange = () => {
      if (cancelled || !trackedInstalling) return;
      if (trackedInstalling.state === 'installed' && navigator.serviceWorker.controller) {
        setWaiting(trackedInstalling);
      }
    };

    const onUpdateFound = () => {
      if (cancelled || !reg) return;
      trackedInstalling?.removeEventListener('statechange', onInstallingStateChange);
      trackedInstalling = reg.installing;
      trackedInstalling?.addEventListener('statechange', onInstallingStateChange);
    };

    const onVisibilityChange = () => {
      if (cancelled || !reg || document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastUpdateCheck < UPDATE_CHECK_THROTTLE_MS) return;
      lastUpdateCheck = now;
      void reg.update().catch(() => {});
    };

    void navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        if (cancelled) return;
        reg = registration;
        if (registration.waiting && navigator.serviceWorker.controller) {
          setWaiting(registration.waiting);
        }
        registration.addEventListener('updatefound', onUpdateFound);
        document.addEventListener('visibilitychange', onVisibilityChange);
      })
      .catch(() => {
        // Sin service worker la app sigue funcionando; solo no hay aviso de versión.
      });

    return () => {
      cancelled = true;
      reg?.removeEventListener('updatefound', onUpdateFound);
      trackedInstalling?.removeEventListener('statechange', onInstallingStateChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  // Multi-pestaña: si otra pestaña activa el SW en espera (o queda reemplazado), cerramos el aviso.
  useEffect(() => {
    if (!waiting) return;
    const onStateChange = () => {
      if (waiting.state === 'activated' || waiting.state === 'redundant') {
        setWaiting((current) => (current === waiting ? null : current));
        reloadingRef.current = false;
        setUpdating(false);
      }
    };
    waiting.addEventListener('statechange', onStateChange);
    return () => waiting.removeEventListener('statechange', onStateChange);
  }, [waiting]);

  const update = useCallback(() => {
    if (!waiting || reloadingRef.current) return;
    if (waiting.state === 'activated' || waiting.state === 'redundant') {
      setWaiting(null);
      return;
    }
    reloadingRef.current = true;
    setUpdating(true);
    navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), {
      once: true,
    });
    waiting.postMessage({ type: 'SKIP_WAITING' });
  }, [waiting]);

  const dismiss = useCallback(() => {
    reloadingRef.current = false;
    setUpdating(false);
    setWaiting(null);
  }, []);

  return { needRefresh: waiting !== null, updating, update, dismiss };
}
