import {
  createHabitInputSchema,
  todayInTimeZone,
  updateHabitInputSchema,
  type FrequencyType,
  type Habit,
} from '@hub/shared';
import type { z } from 'zod';
import { getDb, isForeignKeyViolation, type Executor } from '../../config/db';
import { NotFoundError, UnauthorizedError, ValidationError } from '../../core/errors/app-error';
import { findUser } from '../users/users.repository';
import * as repo from './habits.repository';
import { computeStreaks, isTargetDay, weekMatrix } from './streaks';

type CreateInput = z.output<typeof createHabitInputSchema>;
type UpdateInput = z.output<typeof updateHabitInputSchema>;
export type Clock = () => Date;

const NOT_FOUND = 'Hábito no encontrado.';

const frequencyOf = (row: repo.HabitRow) => ({
  frequencyType: row.frequencyType as FrequencyType,
  targetDays: row.targetDays,
});

function toHabit(row: repo.HabitRow, dates: string[], referenceDate: string): Habit {
  const frequency = frequencyOf(row);
  return {
    id: row.id,
    name: row.name,
    groupName: row.groupName,
    icon: row.icon as Habit['icon'],
    color: row.color,
    frequencyType: frequency.frequencyType,
    targetDays: row.targetDays,
    doneToday: dates.includes(referenceDate),
    week: weekMatrix(frequency, dates, referenceDate),
    ...computeStreaks(frequency, dates, referenceDate),
  };
}

/** "Hoy" del usuario según su zona horaria. */
async function userToday(db: Executor, userId: string, now: Clock): Promise<string> {
  const user = await findUser(db, userId);
  if (!user) throw new UnauthorizedError();
  return todayInTimeZone(user.timezone, now());
}

async function withState(db: Executor, row: repo.HabitRow, referenceDate: string): Promise<Habit> {
  const dates = (await repo.logDates(db, [row.id])).get(row.id) ?? [];
  return toHabit(row, dates, referenceDate);
}

export async function listHabits(
  userId: string,
  date: string | undefined,
  now: Clock,
): Promise<{ data: Habit[]; meta: { date: string } }> {
  const db = getDb();
  const today = await userToday(db, userId, now);
  const referenceDate = date ?? today;
  if (referenceDate > today) {
    throw new ValidationError([], 'No podés consultar un día que todavía no llegó.');
  }
  const rows = await repo.listActive(db, userId);
  const dates = await repo.logDates(
    db,
    rows.map((r) => r.id),
  );
  return {
    data: rows.map((row) => toHabit(row, dates.get(row.id) ?? [], referenceDate)),
    meta: { date: referenceDate },
  };
}

export async function createHabit(userId: string, input: CreateInput, now: Clock): Promise<Habit> {
  const db = getDb();
  const today = await userToday(db, userId, now);
  return toHabit(await repo.insert(db, userId, input), [], today);
}

export async function updateHabit(
  userId: string,
  id: string,
  input: UpdateInput,
  now: Clock,
): Promise<Habit> {
  const db = getDb();
  const current = await repo.findActive(db, userId, id);
  if (!current) throw new NotFoundError(NOT_FOUND);

  const frequencyType = input.frequencyType ?? current.frequencyType;
  const targetDays =
    frequencyType === 'daily'
      ? null
      : input.targetDays !== undefined
        ? input.targetDays
        : current.targetDays;
  if (frequencyType === 'weekdays' && !targetDays?.length) {
    throw new ValidationError([], 'Elegí al menos un día.');
  }
  const row = await repo.update(db, userId, id, { ...input, frequencyType, targetDays });
  if (!row) throw new NotFoundError(NOT_FOUND);
  return withState(db, row, await userToday(db, userId, now));
}

export async function toggleHabit(
  userId: string,
  id: string,
  date: string | undefined,
  now: Clock,
): Promise<Habit> {
  const db = getDb();
  const today = await userToday(db, userId, now);
  const logDate = date ?? today;
  if (logDate > today)
    throw new ValidationError([], 'No podés marcar un día que todavía no llegó.');
  const habit = await repo.findActive(db, userId, id);
  if (!habit) throw new NotFoundError(NOT_FOUND);
  // Desmarcar siempre se puede: hay marcas viejas guardadas en días que no tocan.
  if (!(await repo.removeLog(db, id, logDate))) {
    if (!isTargetDay(frequencyOf(habit), logDate)) {
      throw new ValidationError([], 'Ese día no le toca a este hábito.');
    }
    try {
      await repo.addLog(db, userId, id, logDate);
    } catch (err) {
      // El hábito se eliminó entre el control y el alta.
      if (isForeignKeyViolation(err, 'habit_logs_habit_id_habits_id_fk')) {
        throw new NotFoundError(NOT_FOUND);
      }
      throw err;
    }
  }
  return withState(db, habit, today);
}

/** Sin registros se borra; con historial se archiva. */
export async function deleteHabit(
  userId: string,
  id: string,
): Promise<{ id: string; result: 'deleted' | 'archived' }> {
  return getDb().transaction(async (tx) => {
    const habit = await repo.findActive(tx, userId, id);
    if (!habit) throw new NotFoundError(NOT_FOUND);
    if ((await repo.countLogs(tx, userId, id)) > 0) {
      await repo.archive(tx, userId, id);
      return { id, result: 'archived' as const };
    }
    await repo.hardDelete(tx, userId, id);
    return { id, result: 'deleted' as const };
  });
}
