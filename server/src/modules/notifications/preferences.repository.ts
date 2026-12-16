import { eq } from 'drizzle-orm';
import type { Executor } from '../../config/db';
import { notificationPreferences } from '../../db/schema';

export type PreferencesRow = typeof notificationPreferences.$inferSelect;
export type PreferencesValues = Omit<PreferencesRow, 'userId' | 'updatedAt'>;

export async function find(db: Executor, userId: string): Promise<PreferencesRow | undefined> {
  const [row] = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, userId));
  return row;
}

export async function upsert(
  db: Executor,
  userId: string,
  values: PreferencesValues,
): Promise<PreferencesRow> {
  const [row] = await db
    .insert(notificationPreferences)
    .values({ ...values, userId })
    .onConflictDoUpdate({
      target: notificationPreferences.userId,
      set: { ...values, updatedAt: new Date() },
    })
    .returning();
  return row!;
}
