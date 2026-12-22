import {
  addDays,
  occurrencesBetween,
  scheduleIssues,
  todayInTimeZone,
  type createReminderInputSchema,
  type Recurrence,
  type Reminder,
  type updateReminderInputSchema,
  UPCOMING_DAYS,
} from '@hub/shared';
import type { z } from 'zod';
import { getDb, isForeignKeyViolation, type Executor } from '../../config/db';
import { NotFoundError, UnauthorizedError, ValidationError } from '../../core/errors/app-error';
import { findUser } from '../users/users.repository';
import * as categories from './categories.repository';
import * as repo from './reminders.repository';

type CreateInput = z.output<typeof createReminderInputSchema>;
type UpdateInput = z.output<typeof updateReminderInputSchema>;
export type Clock = () => Date;

const NOT_FOUND = 'Recordatorio no encontrado.';
const BAD_CATEGORY = 'Elegí una categoría válida.';
const NEEDS_DATE = 'Indicá la fecha de la ocurrencia.';

function toReminder(row: repo.ReminderRow, completions: string[]): Reminder {
  return {
    id: row.id,
    title: row.title,
    notes: row.notes,
    date: row.date,
    // La base devuelve HH:MM:SS; la API expone HH:MM.
    time: row.time ? row.time.slice(0, 5) : null,
    recurrence: row.recurrence as Recurrence,
    weekdays: row.weekdays,
    notifyBeforeMinutes: row.notifyBeforeMinutes,
    categoryId: row.categoryId,
    doneAt: row.doneAt ? row.doneAt.toISOString() : null,
    completions,
  };
}

/** "Hoy" del usuario según su zona horaria. */
async function userToday(db: Executor, userId: string, now: Clock): Promise<string> {
  const user = await findUser(db, userId);
  if (!user) throw new UnauthorizedError();
  return todayInTimeZone(user.timezone, now());
}

const windowOf = (today: string) => ({
  from: addDays(today, -UPCOMING_DAYS),
  to: addDays(today, UPCOMING_DAYS),
});

async function withCompletions(
  db: Executor,
  row: repo.ReminderRow,
  today: string,
): Promise<Reminder> {
  const { from, to } = windowOf(today);
  const dates = (await repo.completionDates(db, [row.id], from, to)).get(row.id) ?? [];
  return toReminder(row, dates);
}

/** La categoría pudo eliminarse entre el control y el guardado: mismo 400 que una inexistente. */
async function guardCategory<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (err) {
    if (isForeignKeyViolation(err, 'reminders_category_id_reminder_categories_id_fk')) {
      throw new ValidationError([], BAD_CATEGORY);
    }
    throw err;
  }
}

/** La categoría tiene que ser del usuario; una ajena o inexistente no revela que existe. */
async function assertOwnCategory(
  db: Executor,
  userId: string,
  categoryId: string | null | undefined,
) {
  if (categoryId && !(await categories.exists(db, userId, categoryId))) {
    throw new ValidationError([], BAD_CATEGORY);
  }
}

async function findOrThrow(db: Executor, userId: string, id: string) {
  const row = await repo.findOwned(db, userId, id);
  if (!row) throw new NotFoundError(NOT_FOUND);
  return row;
}

export async function listReminders(
  userId: string,
  now: Clock,
  range: { from?: string; to?: string } = {},
): Promise<{ data: Reminder[]; meta: { today: string } }> {
  const db = getDb();
  const today = await userToday(db, userId, now);
  const rows = await repo.listByUser(db, userId);
  // Con rango (calendario) las marcas son las de ese rango en lugar de la ventana de 60 días.
  const { from, to } =
    range.from && range.to ? { from: range.from, to: range.to } : windowOf(today);
  const dates = await repo.completionDates(
    db,
    rows.map((r) => r.id),
    from,
    to,
  );
  return {
    data: rows.map((row) => toReminder(row, dates.get(row.id) ?? [])),
    meta: { today },
  };
}

export async function createReminder(
  userId: string,
  input: CreateInput,
  now: Clock,
): Promise<Reminder> {
  const db = getDb();
  const today = await userToday(db, userId, now);
  await assertOwnCategory(db, userId, input.categoryId);
  const row = await guardCategory(() => repo.insert(db, userId, input));
  return withCompletions(db, row, today);
}

export async function updateReminder(
  userId: string,
  id: string,
  input: UpdateInput,
  now: Clock,
): Promise<Reminder> {
  const db = getDb();
  const current = await findOrThrow(db, userId, id);

  // Se valida el resultado completo: los campos no enviados conservan su valor.
  const recurrence = (input.recurrence ?? current.recurrence) as Recurrence;
  const merged = {
    title: input.title ?? current.title,
    notes: input.notes !== undefined ? input.notes : current.notes,
    date: input.date !== undefined ? input.date : current.date,
    time: input.time !== undefined ? input.time : current.time,
    recurrence,
    weekdays:
      recurrence === 'weekly'
        ? input.weekdays !== undefined
          ? input.weekdays
          : current.weekdays
        : null,
    notifyBeforeMinutes:
      input.notifyBeforeMinutes !== undefined
        ? input.notifyBeforeMinutes
        : current.notifyBeforeMinutes,
    // Sin enviar no se reescribe: la guardada pudo eliminarse mientras tanto.
    ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
  };
  const [issue] = scheduleIssues(merged);
  if (issue) throw new ValidationError([], issue.message);
  await assertOwnCategory(db, userId, input.categoryId);

  const row = await guardCategory(() => repo.update(db, userId, id, merged));
  if (!row) throw new NotFoundError(NOT_FOUND);
  return withCompletions(db, row, await userToday(db, userId, now));
}

export async function deleteReminder(userId: string, id: string): Promise<void> {
  if (!(await repo.remove(getDb(), userId, id))) throw new NotFoundError(NOT_FOUND);
}

export async function completeReminder(
  userId: string,
  id: string,
  date: string | undefined,
  now: Clock,
): Promise<Reminder> {
  const db = getDb();
  const today = await userToday(db, userId, now);
  const row = await findOrThrow(db, userId, id);
  if (row.recurrence === 'none') {
    await repo.markDone(db, id, true);
  } else {
    if (!date) throw new ValidationError([], NEEDS_DATE);
    if (date > today) throw new ValidationError([], 'No podés marcar un día que todavía no llegó.');
    if (occurrencesBetween(toSchedule(row), date, date).length === 0) {
      throw new ValidationError([], 'Esa fecha no es una ocurrencia de este recordatorio.');
    }
    try {
      await repo.addCompletion(db, id, date);
    } catch (err) {
      // El recordatorio se eliminó entre el control y el alta.
      if (isForeignKeyViolation(err, 'reminder_completions_reminder_id_reminders_id_fk')) {
        throw new NotFoundError(NOT_FOUND);
      }
      throw err;
    }
  }
  return withCompletions(db, await findOrThrow(db, userId, id), today);
}

export async function undoReminder(
  userId: string,
  id: string,
  date: string | undefined,
  now: Clock,
): Promise<Reminder> {
  const db = getDb();
  const today = await userToday(db, userId, now);
  const row = await findOrThrow(db, userId, id);
  if (row.recurrence === 'none') {
    await repo.markDone(db, id, false);
  } else {
    if (!date) throw new ValidationError([], NEEDS_DATE);
    await repo.removeCompletion(db, id, date);
  }
  return withCompletions(db, await findOrThrow(db, userId, id), today);
}

function toSchedule(row: repo.ReminderRow) {
  return {
    date: row.date,
    time: row.time,
    recurrence: row.recurrence as Recurrence,
    weekdays: row.weekdays,
  };
}
