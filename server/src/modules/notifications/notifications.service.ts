import type { PushSubscriptionInput, TestPushResult } from '@hub/shared';
import { getDb } from '../../config/db';
import * as repo from './notifications.repository';
import type { PushSender } from './push-sender';

const USER_AGENT_MAX = 255;

export const TEST_NOTIFICATION = {
  title: 'Utilities Hub',
  body: '¡Listo! Las notificaciones funcionan en este dispositivo.',
  url: '/profile',
} as const;

export async function subscribe(
  userId: string,
  input: PushSubscriptionInput,
  userAgent: string | undefined,
): Promise<{ id: string }> {
  return repo.upsert(getDb(), userId, {
    endpoint: input.endpoint,
    p256dh: input.keys.p256dh,
    auth: input.keys.auth,
    userAgent: userAgent ? userAgent.slice(0, USER_AGENT_MAX) : null,
  });
}

export async function unsubscribe(userId: string, endpoint: string): Promise<void> {
  await repo.removeOwned(getDb(), userId, endpoint);
}

function statusCodeOf(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'statusCode' in error) {
    const { statusCode } = error as { statusCode: unknown };
    return typeof statusCode === 'number' ? statusCode : undefined;
  }
  return undefined;
}

/** Envía la notificación de prueba a todos los dispositivos del usuario. */
export async function sendTest(userId: string, sender: PushSender): Promise<TestPushResult> {
  const db = getDb();
  const subscriptions = await repo.listByUser(db, userId);
  const outcomes = await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await sender.send(subscription, TEST_NOTIFICATION);
        await repo.markSuccess(db, subscription.id);
        return true;
      } catch (error) {
        const statusCode = statusCodeOf(error);
        // Solo el código de estado: el error de la librería trae el endpoint y las cabeceras.
        console.warn(JSON.stringify({ event: 'notifications.push_failed', statusCode }));
        if (statusCode === 404 || statusCode === 410) await repo.removeById(db, subscription.id);
        else await repo.markFailure(db, subscription.id);
        return false;
      }
    }),
  );
  const sent = outcomes.filter(Boolean).length;
  return { sent, failed: outcomes.length - sent };
}

/** Una tarea del despertador. La fase 3 registra acá los avisos; en la fase 2 no hay ninguna. */
export type TickJob = () => Promise<void>;
export const tickJobs: TickJob[] = [];

export async function runTick(jobs: TickJob[]): Promise<void> {
  for (const job of jobs) await job();
  console.log(JSON.stringify({ event: 'notifications.tick', jobs: jobs.length }));
}
