import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { localDateTimeInTimeZone, todayInTimeZone, type PushDevice } from '@hub/shared';
import { ApiRequestError } from '../../../core/api/http';
import { Button } from '../../../core/components/Button';
import { LoadingRegion, QueryError, Skeleton } from '../../../core/components/Skeleton';
import { FormError } from '../../auth/FormError';
import { relativeDate } from '../../reminders/labels';
import { removeDevice } from './api';
import {
  currentSubscription,
  refreshDeviceStatus,
  useBrowserPush,
  useDevices,
} from './device-status';
import { detectPushSupport } from './push-support';

function lastDelivery(device: PushDevice, timeZone: string): string {
  if (!device.lastSuccessAt) return 'Todavía no se le envió ningún aviso.';
  const { date, time } = localDateTimeInTimeZone(timeZone, new Date(device.lastSuccessAt));
  return `Último aviso enviado: ${relativeDate(date, todayInTimeZone(timeZone))} a las ${time}.`;
}

/** Los dispositivos de la cuenta (CU-17), también desde un navegador sin push. */
export function DevicesCard({ timeZone }: { timeZone: string }) {
  const [support] = useState(detectPushSupport);
  const client = useQueryClient();
  const browser = useBrowserPush(support.kind === 'supported');
  const devices = useDevices({ refetchOnMount: 'always' });
  const ownHash = browser?.subscription?.endpointHash;

  const remove = useMutation({
    mutationFn: async ({ id, own }: { id: string; own: boolean }) => {
      await removeDevice(id);
      if (own) await (await currentSubscription())?.unsubscribe();
    },
    onSettled: () => refreshDeviceStatus(client),
  });

  return (
    <section aria-labelledby="devices-heading" className="card flex flex-col gap-4 p-6">
      <div>
        <h2 id="devices-heading" className="text-lg font-semibold tracking-tight">
          Dispositivos con avisos
        </h2>
        <p className="text-sm text-ink-muted">
          Los avisos llegan solo a los dispositivos de esta cuenta.
        </p>
      </div>
      {devices.isError ? (
        <QueryError
          message="No pudimos cargar tus dispositivos."
          onRetry={() => void devices.refetch()}
        />
      ) : !devices.data ? (
        <LoadingRegion>
          <Skeleton className="h-12 w-full" />
        </LoadingRegion>
      ) : devices.data.length === 0 ? (
        <p className="text-sm text-ink-muted">
          Ningún dispositivo tiene los avisos activados en esta cuenta.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {devices.data.map((device) => {
            const own = device.endpointHash === ownHash;
            return (
              <li key={device.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                    <span>{device.label}</span>
                    {own && (
                      <span className="rounded-full bg-sunken px-2 text-xs text-ink-muted">
                        Este dispositivo
                      </span>
                    )}
                  </p>
                  <p className="text-sm tabular-nums text-ink-muted">
                    {lastDelivery(device, timeZone)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  className="shrink-0 px-3"
                  aria-label={`Quitar ${device.label}`}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate({ id: device.id, own })}
                >
                  Quitar
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <FormError
        message={
          remove.error
            ? remove.error instanceof ApiRequestError
              ? remove.error.message
              : 'No se pudo quitar el dispositivo.'
            : null
        }
      />
    </section>
  );
}
