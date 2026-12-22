import { and, asc, between, eq, inArray, sql } from 'drizzle-orm';
import type { Executor } from '../../config/db';
import { reminderCompletions, reminders } from '../../db/schema';

export type ReminderRow = typeof reminders.$inferSelect;
export type ReminderValues = Pick<
  ReminderRow,
  'title' | 'notes' | 'date' | 'time' | 'recurrence' | 'weekdays'
> & {
  notifyBeforeMinutes?: number | null;
  categoryId?: string | null;
};

const owned = (userId: string, id: string) =>
  and(eq(reminders.userId, userId), eq(reminders.id, id));

export function listByUser(db: Executor, userId: string) {
  return db
    .select()
    .from(reminders)
    .where(eq(reminders.userId, userId))
    .orderBy(asc(reminders.createdAt), asc(reminders.id));
}

export async function findOwned(db: Executor, userId: string, id: string) {
  const [row] = await db.select().from(reminders).where(owned(userId, id)).limit(1);
  return row;
}

export async function insert(db: Executor, userId: string, values: ReminderValues) {
  const [row] = await db
    .insert(reminders)
    .values({ ...values, userId })
    .returning();
  return row!;
}

export async function update(
  db: Executor,
  userId: string,
  id: string,
  values: Partial<ReminderValues>,
) {
  const [row] = await db
    .update(reminders)
    .set({ ...values, updatedAt: new Date() })
    .where(owned(userId, id))
    .returning();
  return row;
}

export async function remove(db: Executor, userId: string, id: string): Promise<boolean> {
  const rows = await db.delete(reminders).where(owned(userId, id)).returning({ id: reminders.id });
  return rows.length > 0;
}

/** Marca hecho un recordatorio único; si ya lo estaba conserva la fecha original. */
export async function markDone(db: Executor, id: string, done: boolean): Promise<void> {
  await db
    .update(reminders)
    .set({
      doneAt: done ? sql`coalesce(${reminders.doneAt}, now())` : null,
      updatedAt: new Date(),
    })
    .where(eq(reminders.id, id));
}

/** Fechas tachadas de cada recordatorio dentro de `[from, to]`, ordenadas. */
export async function completionDates(
  db: Executor,
  reminderIds: string[],
  from: string,
  to: string,
): Promise<Map<string, string[]>> {
  const byReminder = new Map<string, string[]>(reminderIds.map((id) => [id, []]));
  if (reminderIds.length === 0) return byReminder;
  const rows = await db
    .select({
      reminderId: reminderCompletions.reminderId,
      occurrenceDate: reminderCompletions.occurrenceDate,
    })
    .from(reminderCompletions)
    .where(
      and(
        inArray(reminderCompletions.reminderId, reminderIds),
        between(reminderCompletions.occurrenceDate, from, to),
      ),
    )
    .orderBy(asc(reminderCompletions.occurrenceDate));
  for (const row of rows) byReminder.get(row.reminderId)?.push(row.occurrenceDate);
  return byReminder;
}

export async function addCompletion(db: Executor, reminderId: string, occurrenceDate: string) {
  await db.insert(reminderCompletions).values({ reminderId, occurrenceDate }).onConflictDoNothing();
}

export async function removeCompletion(db: Executor, reminderId: string, occurrenceDate: string) {
  await db
    .delete(reminderCompletions)
    .where(
      and(
        eq(reminderCompletions.reminderId, reminderId),
        eq(reminderCompletions.occurrenceDate, occurrenceDate),
      ),
    );
}
