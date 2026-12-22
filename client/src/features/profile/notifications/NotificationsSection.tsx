import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ApiRequestError } from '../../../core/api/http';
import { Button } from '../../../core/components/Button';
import { QueryError } from '../../../core/components/Skeleton';
import { FormError } from '../../auth/FormError';
import {
  deleteSubscription,
  fetchVapidPublicKey,
  saveSubscription,
  sendTestNotification,
} from './api';
import { detectPushSupport, urlBase64ToUint8Array } from './push-support';
import { StatusNotice } from '../../../core/components/StatusNotice';

const IOS_NOT_INSTALLED =
  'En iPhone, primero instalá la app (Compartir → Agregar a pantalla de inicio) y abrila desde el ícono.';
const UNSUPPORTED = 'Este navegador no permite notificaciones.';
const DENIED =
  'Bloqueaste las notificaciones de este sitio. Para volver a activarlas, habilitalas en la configuración del navegador (el candado junto a la dirección) y recargá la página.';
const NOT_CONFIGURED = 'Las notificaciones todavía no están configuradas en el servidor.';
const NO_PERMISSION = 'No diste el permiso, así que las notificaciones no se activaron.';
const NO_WORKER = 'La app todavía no terminó de prepararse. Recargá la app e intentá de nuevo.';
const DEVICE_CAP = 'Llegaste al máximo de dispositivos; desactivá uno.';

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Error con un mensaje ya pensado para mostrar tal cual. */
class NotifyError extends Error {}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiRequestError || error instanceof NotifyError
    ? error.message
    : fallback;
}

function devices(count: number): string {
  return `${count} ${count === 1 ? 'dispositivo' : 'dispositivos'}`;
}

function Intro({ children }: { children: string }) {
  return <p className="text-sm text-ink-muted">{children}</p>;
}

export function NotificationsSection() {
  const [support] = useState(detectPushSupport);
  const supported = support.kind === 'supported';
  const [permission, setPermission] = useState<NotificationPermission>(
    support.kind === 'supported' ? support.permission : 'default',
  );
  // null: todavía no se sabe si este dispositivo ya tiene una suscripción.
  const [active, setActive] = useState<boolean | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const canSubscribe = supported && permission !== 'denied';
  const key = useQuery({
    queryKey: ['notifications', 'vapid-public-key'],
    queryFn: fetchVapidPublicKey,
    enabled: canSubscribe,
    retry: false,
    staleTime: Infinity,
  });
  const notConfigured = key.error instanceof ApiRequestError && key.error.status === 503;

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    currentSubscription()
      .then((subscription) => !cancelled && setActive(subscription !== null))
      .catch(() => !cancelled && setActive(false));
    return () => {
      cancelled = true;
    };
  }, [supported]);

  const enable = useMutation({
    mutationFn: async (publicKey: string) => {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'default') throw new NotifyError(NO_PERMISSION);
      if (result !== 'granted') return false;
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) throw new NotifyError(NO_WORKER);
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));
      try {
        await saveSubscription(subscription.toJSON());
      } catch (error) {
        // Sin registro en el server no sirve: se deshace para que reintentar parta de cero.
        await subscription.unsubscribe().catch(() => false);
        throw error;
      }
      return true;
    },
    onMutate: () => {
      setNotice(null);
      setFailure(null);
    },
    onSuccess: (done) => setActive(done ? true : false),
    onError: (error) =>
      setFailure(
        error instanceof ApiRequestError && error.status === 409
          ? DEVICE_CAP
          : errorMessage(error, 'No se pudieron activar las notificaciones.'),
      ),
  });

  const test = useMutation({
    mutationFn: sendTestNotification,
    onMutate: () => {
      setNotice(null);
      setFailure(null);
    },
    onSuccess: ({ sent, failed }) => {
      if (sent === 0) {
        setFailure(
          'No se pudo enviar la notificación de prueba. Probá desactivar y volver a activar las notificaciones en este dispositivo.',
        );
      } else {
        setNotice(
          `Enviada a ${devices(sent)}.${failed > 0 ? ` No llegó a ${devices(failed)}.` : ''}`,
        );
      }
    },
    onError: (error) => setFailure(errorMessage(error, 'No se pudo enviar la prueba.')),
  });

  const disable = useMutation({
    mutationFn: async () => {
      const subscription = await currentSubscription();
      if (subscription) {
        // Primero el server: si falla, la suscripción local sigue y se puede reintentar.
        await deleteSubscription(subscription.endpoint);
        await subscription.unsubscribe();
      }
    },
    onMutate: () => {
      setNotice(null);
      setFailure(null);
    },
    onSuccess: () => setActive(false),
    onError: (error) => setFailure(errorMessage(error, 'No se pudieron desactivar.')),
  });

  const busy = enable.isPending || test.isPending || disable.isPending;

  let body;
  if (support.kind === 'unsupported') body = <Intro>{UNSUPPORTED}</Intro>;
  else if (support.kind === 'ios-not-installed') body = <Intro>{IOS_NOT_INSTALLED}</Intro>;
  else if (permission === 'denied') body = <Intro>{DENIED}</Intro>;
  else if (active) {
    body = (
      <>
        <StatusNotice variant="saved">
          Las notificaciones están activas en este dispositivo.
        </StatusNotice>
        <div className="flex flex-wrap gap-3">
          <Button type="button" disabled={busy} aria-busy={test.isPending} onClick={() => test.mutate()}>
            Probar notificación
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            aria-busy={disable.isPending}
            onClick={() => disable.mutate()}
          >
            Desactivar en este dispositivo
          </Button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        {notConfigured && <Intro>{NOT_CONFIGURED}</Intro>}
        {key.isError && !notConfigured && (
          <QueryError
            message={errorMessage(key.error, 'No se pudo comprobar la configuración de notificaciones.')}
            onRetry={() => void key.refetch()}
          />
        )}
        <Button
          type="button"
          className="self-start"
          disabled={busy || active === null || !key.data}
          aria-busy={enable.isPending}
          onClick={() => key.data && enable.mutate(key.data)}
        >
          Activar en este dispositivo
        </Button>
      </>
    );
  }

  return (
    <section
      aria-labelledby="notifications-heading"
      className="card flex flex-col gap-4 p-6"
    >
      <div>
        <h2 id="notifications-heading" className="text-lg font-semibold tracking-tight">
          Notificaciones
        </h2>
        <p className="text-sm text-ink-muted">
          Activá las notificaciones en este dispositivo para recibir tus recordatorios y avisos
          diarios.
        </p>
      </div>
      {body}
      {notice && (
        <StatusNotice variant="saved">
          {notice}
        </StatusNotice>
      )}
      <FormError message={failure} />
    </section>
  );
}
