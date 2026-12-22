import { useQuery, type QueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { fetchDevices } from './api';
import { urlBase64ToUint8Array } from './push-support';

const DEVICES_KEY = ['notifications', 'devices'];

export async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker?.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function readBrowser() {
  const subscription = await currentSubscription().catch(() => null);
  const key = subscription?.options?.applicationServerKey;
  return {
    permission: Notification.permission,
    subscription: subscription && {
      endpointHash: await sha256Hex(subscription.endpoint),
      key: key ? new Uint8Array(key) : null,
    },
  };
}

/** Sin la clave (un navegador que no la expone) no hay con qué comparar: decide el server. */
export function usesKey(key: ArrayBuffer | Uint8Array | null | undefined, publicKey: string) {
  if (!key) return true;
  const actual = new Uint8Array(key);
  const expected = urlBase64ToUint8Array(publicKey);
  return actual.length === expected.length && expected.every((byte, i) => byte === actual[i]);
}

/** Las lecturas del navegador montadas, para repetirlas después de activar o quitar. */
const readers = new Set<() => Promise<void>>();

/**
 * Permiso y suscripción de este navegador (`undefined` mientras se leen); se releen al volver a la
 * app. No es un dato del server, por eso no pasa por React Query.
 */
export function useBrowserPush(enabled: boolean) {
  const [state, setState] = useState<Awaited<ReturnType<typeof readBrowser>>>();
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const read = async () => {
      const next = await readBrowser();
      if (!cancelled) setState(next);
    };
    void read();
    readers.add(read);
    document.addEventListener('visibilitychange', read);
    return () => {
      cancelled = true;
      readers.delete(read);
      document.removeEventListener('visibilitychange', read);
    };
  }, [enabled]);
  return state;
}

/** Los dispositivos con avisos de la cuenta actual. */
export function useDevices(options: { enabled?: boolean; refetchOnMount?: 'always' } = {}) {
  return useQuery({
    queryKey: DEVICES_KEY,
    queryFn: fetchDevices,
    retry: false,
    // Sin red tiene que fallar (estado desconocido), no quedar en pausa.
    networkMode: 'always',
    staleTime: 30_000,
    refetchOnWindowFocus: 'always',
    ...options,
  });
}

/** Primero el navegador: así la lista nueva nunca se compara contra una suscripción vieja. */
export async function refreshDeviceStatus(client: QueryClient) {
  await Promise.all([...readers].map((read) => read()));
  await client.invalidateQueries({ queryKey: DEVICES_KEY });
}
