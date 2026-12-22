import { and, asc, count, eq, inArray, isNull } from 'drizzle-orm';
import type { Executor } from '../../config/db';
import { habitLogs, habits } from '../../db/schema';

export type HabitRow = typeof habits.$inferSelect;
export type HabitValues = Pick<
  HabitRow,
  'name' | 'groupName' | 'icon' | 'color' | 'frequencyType' | 'targetDays'
>;

const active = (userId: string) => and(eq(habits.userId, userId), isNull(habits.archivedAt));

export function listActive(db: Executor, userId: string) {
  return db
    .select()
    .from(habits)
    .where(active(userId))
    .orderBy(asc(habits.createdAt), asc(habits.name));
}

export async function findActive(db: Executor, userId: string, id: string) {
  const [row] = await db
    .select()
    .from(habits)
    .where(and(active(userId), eq(habits.id, id)))
    .limit(1);
  return row;
}

export async function insert(db: Executor, userId: string, values: HabitValues) {
  const [row] = await db
    .insert(habits)
    .values({ ...values, userId })
    .returning();
  return row!;
}

export async function update(
  db: Executor,
  userId: string,
  id: string,
  values: Partial<HabitValues>,
) {
  const [row] = await db
    .update(habits)
    .set({ ...values, updatedAt: new Date() })
    .where(and(active(userId), eq(habits.id, id)))
    .returning();
  return row;
}

export async function logDates(db: Executor, habitIds: string[]): Promise<Map<string, string[]>> {
  const byHabit = new Map<string, string[]>(habitIds.map((id) => [id, []]));
  if (habitIds.length === 0) return byHabit;
  const rows = await db
    .select({ habitId: habitLogs.habitId, logDate: habitLogs.logDate })
    .from(habitLogs)
    .where(and(inArray(habitLogs.habitId, habitIds), eq(habitLogs.completed, true)));
  for (const row of rows) byHabit.get(row.habitId)?.push(row.logDate);
  return byHabit;
}

/** Borra el check-in del día; devuelve si existía. */
export async function removeLog(db: Executor, habitId: string, logDate: string): Promise<boolean> {
  const removed = await db
    .delete(habitLogs)
    .where(and(eq(habitLogs.habitId, habitId), eq(habitLogs.logDate, logDate)))
    .returning({ id: habitLogs.id });
  return removed.length > 0;
}

export async function addLog(db: Executor, userId: string, habitId: string, logDate: string) {
  await db.insert(habitLogs).values({ userId, habitId, logDate }).onConflictDoNothing();
}

export async function countLogs(db: Executor, userId: string, habitId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(habitLogs)
    .where(and(eq(habitLogs.userId, userId), eq(habitLogs.habitId, habitId)));
  return row?.value ?? 0;
}

const owned = (userId: string, id: string) => and(eq(habits.userId, userId), eq(habits.id, id));

export async function hardDelete(db: Executor, userId: string, id: string): Promise<void> {
  await db.delete(habits).where(owned(userId, id));
}

export async function archive(db: Executor, userId: string, id: string): Promise<void> {
  await db
    .update(habits)
    .set({ archivedAt: new Date(), updatedAt: new Date() })
    .where(owned(userId, id));
}
