import { and, asc, eq, sql } from 'drizzle-orm';
import type { Executor } from '../../config/db';
import { reminderCategories } from '../../db/schema';

export type ReminderCategoryRow = typeof reminderCategories.$inferSelect;
type CategoryChanges = Partial<Pick<ReminderCategoryRow, 'name' | 'color'>>;

const owned = (userId: string, id: string) =>
  and(eq(reminderCategories.userId, userId), eq(reminderCategories.id, id));

export function listByUser(db: Executor, userId: string) {
  return db
    .select()
    .from(reminderCategories)
    .where(eq(reminderCategories.userId, userId))
    .orderBy(asc(sql`lower(${reminderCategories.name})`), asc(reminderCategories.id));
}

export async function exists(db: Executor, userId: string, id: string): Promise<boolean> {
  const [row] = await db
    .select({ id: reminderCategories.id })
    .from(reminderCategories)
    .where(owned(userId, id))
    .limit(1);
  return row !== undefined;
}

export async function insert(
  db: Executor,
  userId: string,
  values: { name: string; color: string },
) {
  const [row] = await db
    .insert(reminderCategories)
    .values({ ...values, userId })
    .returning();
  return row!;
}

export async function update(db: Executor, userId: string, id: string, changes: CategoryChanges) {
  const [row] = await db
    .update(reminderCategories)
    .set({ ...changes, updatedAt: new Date() })
    .where(owned(userId, id))
    .returning();
  return row;
}

export async function remove(db: Executor, userId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(reminderCategories)
    .where(owned(userId, id))
    .returning({ id: reminderCategories.id });
  return rows.length > 0;
}
