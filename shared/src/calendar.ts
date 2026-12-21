import { z } from 'zod';
import { addDays, daysInMonth, isoDateSchema, weekdayOf } from './dates';
import { occurrencesBetween, type ReminderLike } from './reminders';

/** Máximo de días (inclusive) de un rango pedido al calendario. */
export const CALENDAR_MAX_RANGE_DAYS = 62;

const RANGE_MESSAGE = 'Indicá un rango de fechas válido de hasta 62 días.';

/** Lunes de la semana que contiene `date`. */
function mondayOf(date: string): string {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

/** Los 7 días (lunes a domingo) de la semana que contiene `date`. */
export function weekOf(date: string): string[] {
  const monday = mondayOf(date);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/**
 * Semanas completas (lunes a domingo) que cubren el mes `YYYY-MM`, con días de los meses vecinos.
 * En los bordes del rango válido (1900-2100) incluye días de 1899 o 2101: el caller decide cómo tratarlos.
 */
export function monthGrid(month: string): string[][] {
  const first = mondayOf(`${month}-01`);
  const last = addDays(mondayOf(`${month}-${String(daysInMonth(month)).padStart(2, '0')}`), 6);
  const weeks: string[][] = [];
  for (let start = first; start <= last; start = addDays(start, 7)) weeks.push(weekOf(start));
  return weeks;
}

export type CalendarReminder = ReminderLike & { title: string };

export interface CalendarItem<T extends CalendarReminder> {
  reminder: T;
  date: string;
  done: boolean;
}

/**
 * Ocurrencias de `[from, to]` (inclusivo) agrupadas por día (solo días con ocurrencias).
 * Excluye los sin fecha e incluye los hechos. Orden: sin hora, luego hora, luego título.
 */
export function groupOccurrencesByDay<T extends CalendarReminder>(
  reminders: T[],
  from: string,
  to: string,
): Record<string, CalendarItem<T>[]> {
  const byDay: Record<string, CalendarItem<T>[]> = {};
  for (const reminder of reminders) {
    if (!reminder.date) continue;
    const completed = new Set(reminder.completions);
    for (const date of occurrencesBetween(reminder, from, to)) {
      const done = reminder.recurrence === 'none' ? reminder.doneAt !== null : completed.has(date);
      (byDay[date] ??= []).push({ reminder, date, done });
    }
  }
  for (const items of Object.values(byDay)) {
    items.sort(
      (a, b) =>
        (a.reminder.time ?? '').localeCompare(b.reminder.time ?? '') ||
        a.reminder.title.localeCompare(b.reminder.title),
    );
  }
  return byDay;
}

/** Query de `GET /reminders`: `from` y `to` juntas o ninguna; fechas válidas, `from <= to`, hasta 62 días. */
export const reminderRangeQuerySchema = z
  .object({ from: z.unknown().optional(), to: z.unknown().optional() })
  .transform((value, ctx): { from?: string; to?: string } => {
    if (value.from === undefined && value.to === undefined) return {};
    const from = isoDateSchema.safeParse(value.from);
    const to = isoDateSchema.safeParse(value.to);
    const valid =
      from.success &&
      to.success &&
      from.data <= to.data &&
      addDays(from.data, CALENDAR_MAX_RANGE_DAYS - 1) >= to.data;
    if (!from.success || !to.success || !valid) {
      ctx.addIssue({ code: 'custom', message: RANGE_MESSAGE });
      return z.NEVER;
    }
    return { from: from.data, to: to.data };
  });
