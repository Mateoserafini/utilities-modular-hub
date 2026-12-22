import { and, count, eq, gte, lt, sql } from 'drizzle-orm';
import type { Executor } from '../../config/db';
import { pushSubscriptions } from '../../db/schema';

export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;

/** Tras este número de fallas seguidas (distintas de 404/410) la suscripción se poda. */
export const MAX_PUSH_FAILURES = 10;

export interface SubscriptionValues {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
}

export async function countByUser(db: Executor, userId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));
  return row?.n ?? 0;
}

export async function hasOwnedEndpoint(
  db: Executor,
  userId: string,
  endpoint: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)))
    .limit(1);
  return row !== undefined;
}

/** Un endpoint pertenece a un solo usuario: si ya existía (de quien sea), pasa al usuario actual. */
export async function upsert(db: Executor, userId: string, values: SubscriptionValues) {
  const [row] = await db
    .insert(pushSubscriptions)
    .values({ ...values, userId })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        userId,
        p256dh: values.p256dh,
        auth: values.auth,
        userAgent: values.userAgent,
        failureCount: 0,
      },
    })
    .returning({ id: pushSubscriptions.id });
  return row!;
}

export function removeOwned(db: Executor, userId: string, endpoint: string) {
  return db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)));
}

/** `false` si ese id no es un dispositivo de este usuario. */
export async function removeOwnedById(db: Executor, userId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.id, id)))
    .returning({ id: pushSubscriptions.id });
  return rows.length > 0;
}

export function listByUser(db: Executor, userId: string) {
  return db
    .select()
    .from(pushSubscriptions)
    .where(
      and(
        eq(pushSubscriptions.userId, userId),
        lt(pushSubscriptions.failureCount, MAX_PUSH_FAILURES),
      ),
    );
}

export function removeById(db: Executor, id: string) {
  return db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id));
}

export function markSuccess(db: Executor, id: string) {
  return db
    .update(pushSubscriptions)
    .set({ failureCount: 0, lastSuccessAt: new Date() })
    .where(eq(pushSubscriptions.id, id));
}

export async function markFailure(db: Executor, id: string): Promise<void> {
  const [row] = await db
    .update(pushSubscriptions)
    .set({ failureCount: sql`${pushSubscriptions.failureCount} + 1` })
    .where(eq(pushSubscriptions.id, id))
    .returning({ failureCount: pushSubscriptions.failureCount });
  if (row && row.failureCount >= MAX_PUSH_FAILURES) {
    await removeById(db, id);
  }
}

export function pruneFailed(db: Executor) {
  return db
    .delete(pushSubscriptions)
    .where(gte(pushSubscriptions.failureCount, MAX_PUSH_FAILURES));
}
