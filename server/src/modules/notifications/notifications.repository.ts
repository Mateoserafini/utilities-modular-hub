import { and, eq, sql } from 'drizzle-orm';
import type { Executor } from '../../config/db';
import { pushSubscriptions } from '../../db/schema';

export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;

export interface SubscriptionValues {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string | null;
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

export function listByUser(db: Executor, userId: string) {
  return db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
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

export function markFailure(db: Executor, id: string) {
  return db
    .update(pushSubscriptions)
    .set({ failureCount: sql`${pushSubscriptions.failureCount} + 1` })
    .where(eq(pushSubscriptions.id, id));
}
