import { useEffect, useRef, useState } from 'react';

const GIS_SRC = 'https://accounts.google.com/gsi/client';
let loading: Promise<void> | null = null;

function loadGoogleIdentity(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      reject(new Error('No se pudo cargar Google'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** Botón oficial de Google Identity Services. Sin VITE_GOOGLE_CLIENT_ID no se muestra. */
export function GoogleButton({ onCredential }: { onCredential: (idToken: string) => void }) {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const container = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  callback.current = onCredential;

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;
    loadGoogleIdentity()
      .then(() => {
        const id = window.google?.accounts.id;
        if (cancelled || !id || !container.current) return;
        const available = container.current.clientWidth;
        const width = available > 0 ? Math.min(320, available) : 320;
        const dark = document.documentElement.dataset.theme === 'dark';
        id.initialize({
          client_id: clientId,
          callback: ({ credential }) => callback.current(credential),
          ux_mode: 'popup',
        });
        container.current.replaceChildren();
        id.renderButton(container.current, {
          theme: dark ? 'filled_black' : 'outline',
          size: 'large',
          text: 'continue_with',
          width,
          locale: 'es',
        });
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('failed');
      });
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  if (!clientId || status === 'failed') return null;
  return (
    <div className="flex flex-col gap-4">
      {status === 'ready' && (
        <div className="flex items-center gap-3 text-sm text-ink-muted">
          <span className="h-px flex-1 bg-line" />o<span className="h-px flex-1 bg-line" />
        </div>
      )}
      <div ref={container} className="flex min-h-11 justify-center overflow-hidden" />
    </div>
  );
}
