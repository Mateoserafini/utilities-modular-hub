import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { PushDevice, PushSubscriptionInput, TestPushResult } from '@hub/shared';
import { getDb } from '../../config/db';
import { ConflictError, NotFoundError, UnauthorizedError } from '../../core/errors/app-error';
import { purgeRateLimitsJob } from '../../core/middleware/rate-limit';
import { findUserById } from '../auth/auth.repository';
import { purgeDemoAccountsJob } from '../auth/demo.jobs';
import { deviceLabel } from './device-label';
import {
  expensesNudgeJob,
  habitsNudgeJob,
  purgeDeliveriesJob,
  reminderAlertsJob,
} from './alerts.jobs';
import * as repo from './notifications.repository';
import {
  IMMEDIATE_DELIVERY,
  type PushDelivery,
  type PushPayload,
  type PushSender,
} from './push-sender';

const USER_AGENT_MAX = 255;
const SEND_CONCURRENCY = 4;

export const MAX_PUSH_SUBSCRIPTIONS = 10;
export const DEMO_MAX_PUSH_SUBSCRIPTIONS = 2;
export const SUBSCRIPTION_CAP_MESSAGE =
  'Alcanzaste el máximo de dispositivos con notificaciones activas.';

export const TEST_NOTIFICATION = {
  title: 'Utilities Hub',
  body: '¡Listo! Las notificaciones funcionan en este dispositivo.',
  url: '/profile',
} as const;

export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]!);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function subscribe(
  userId: string,
  input: PushSubscriptionInput,
  userAgent: string | undefined,
): Promise<{ id: string }> {
  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`push-sub:${userId}`}, 0))`,
    );
    const user = await findUserById(tx, userId);
    if (!user) throw new UnauthorizedError();
    const cap = user.demoExpiresAt ? DEMO_MAX_PUSH_SUBSCRIPTIONS : MAX_PUSH_SUBSCRIPTIONS;
    const alreadyOwned = await repo.hasOwnedEndpoint(tx, userId, input.endpoint);
    if (!alreadyOwned && (await repo.countByUser(tx, userId)) >= cap) {
      throw new ConflictError(SUBSCRIPTION_CAP_MESSAGE);
    }
    return repo.upsert(tx, userId, {
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      userAgent: userAgent ? userAgent.slice(0, USER_AGENT_MAX) : null,
    });
  });
}

export async function unsubscribe(userId: string, endpoint: string): Promise<void> {
  await repo.removeOwned(getDb(), userId, endpoint);
}

/** Los dispositivos que hoy reciben los avisos de la cuenta, los más viejos primero. */
export async function listDevices(userId: string): Promise<PushDevice[]> {
  const rows = await repo.listByUser(getDb(), userId);
  return rows
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((row) => ({
      id: row.id,
      label: deviceLabel(row.userAgent),
      createdAt: row.createdAt.toISOString(),
      lastSuccessAt: row.lastSuccessAt?.toISOString() ?? null,
      endpointHash: createHash('sha256').update(row.endpoint).digest('hex'),
    }));
}

export async function removeDevice(userId: string, id: string): Promise<void> {
  if (!(await repo.removeOwnedById(getDb(), userId, id))) {
    throw new NotFoundError('Dispositivo no encontrado.');
  }
}

function statusCodeOf(error: unknown): number | undefined {
  if (typeof error === 'object' && error !== null && 'statusCode' in error) {
    const { statusCode } = error as { statusCode: unknown };
    return typeof statusCode === 'number' ? statusCode : undefined;
  }
  return undefined;
}

/** Solo el tipo de un error: su mensaje puede traer datos del usuario o de la suscripción. */
export const errorName = (error: unknown) => (error instanceof Error ? error.name : 'unknown');

/** Sin respuesta (red o timeout), 429 o 5xx: el mismo envío puede salir más tarde. */
const isRetryable = (statusCode: number | undefined) =>
  statusCode === undefined || statusCode === 429 || statusCode >= 500;

/**
 * Envía un aviso a todos los dispositivos del usuario con concurrencia acotada y limpia los dados
 * de baja. `retryable`: ningún dispositivo lo aceptó y al menos uno falló de forma pasajera.
 * Sin `countFailures` (un reintento) la falla no suma para podar la suscripción.
 */
export async function sendToUser(
  userId: string,
  payload: PushPayload,
  delivery: PushDelivery,
  sender: PushSender,
  countFailures = true,
): Promise<TestPushResult & { retryable: boolean }> {
  const db = getDb();
  const subscriptions = await repo.listByUser(db, userId);
  const outcomes = await mapWithConcurrency(subscriptions, SEND_CONCURRENCY, async (subscription) => {
    let accepted = false;
    try {
      await sender.send(subscription, payload, delivery);
      accepted = true;
      await repo.markSuccess(db, subscription.id);
      return 'sent';
    } catch (error) {
      const statusCode = statusCodeOf(error);
      // Solo el código de estado: el error de la librería trae el endpoint y las cabeceras.
      console.warn(JSON.stringify({ event: 'notifications.push_failed', statusCode }));
      if (statusCode === 404 || statusCode === 410) await repo.removeById(db, subscription.id);
      else if (countFailures) await repo.markFailure(db, subscription.id);
      // Ya aceptado y falló anotarlo: nunca es 'retry', reintentarlo lo duplicaría.
      if (accepted) return 'unrecorded';
      return isRetryable(statusCode) ? 'retry' : 'rejected';
    }
  });
  const sent = outcomes.filter((outcome) => outcome === 'sent').length;
  const retryable =
    outcomes.includes('retry') && !outcomes.includes('sent') && !outcomes.includes('unrecorded');
  return { sent, failed: outcomes.length - sent, retryable };
}

/** Envía la notificación de prueba a todos los dispositivos del usuario. */
export async function sendTest(userId: string, sender: PushSender): Promise<TestPushResult> {
  const { sent, failed } = await sendToUser(
    userId,
    TEST_NOTIFICATION,
    IMMEDIATE_DELIVERY,
    sender,
  );
  return { sent, failed };
}

/** Lo que recibe cada tarea del despertador: la hora del tick y el envío push (sin VAPID, ninguno). */
export interface TickContext {
  now: Date;
  sender?: PushSender;
}

/** Una tarea del despertador (CU-18). Su nombre de función identifica la tarea en los logs. */
export type TickJob = (ctx: TickContext) => Promise<void>;
export const tickJobs: TickJob[] = [
  purgeDemoAccountsJob,
  reminderAlertsJob,
  expensesNudgeJob,
  habitsNudgeJob,
  purgeDeliveriesJob,
  purgeRateLimitsJob,
];

/** Corre cada tarea por separado: una que falla se loguea y no frena a las demás. */
export async function runTick(jobs: TickJob[], ctx: TickContext): Promise<void> {
  for (const job of jobs) {
    try {
      await job(ctx);
    } catch (error) {
      console.warn(
        JSON.stringify({
          event: 'notifications.job_failed',
          job: job.name || 'anonymous',
          error: errorName(error),
        }),
      );
    }
  }
  console.log(JSON.stringify({ event: 'notifications.tick', jobs: jobs.length }));
}
