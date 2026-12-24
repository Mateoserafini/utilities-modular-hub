import { z } from 'zod';
import {
  addDays,
  daysInMonth,
  isoDateSchema,
  localDateTimeInTimeZone,
  shiftMonth,
  weekdayOf,
  zonedDateTimeToUtc,
} from './dates';

export const RECURRENCES = ['none', 'daily', 'weekly', 'monthly'] as const;
export type Recurrence = (typeof RECURRENCES)[number];

/** Días hacia atrás en los que una ocurrencia sin tachar de un recordatorio que se repite sigue vencida. */
export const OVERDUE_DAYS = 7;
/** Días hacia adelante en los que se lista la próxima ocurrencia de un recordatorio que se repite. */
export const UPCOMING_DAYS = 60;

const titleSchema = z
  .string()
  .trim()
  .min(1, 'El título es obligatorio.')
  .max(120, 'Máximo 120 caracteres.');

const notesSchema = z
  .string()
  .trim()
  .max(1000, 'Máximo 1000 caracteres.')
  .nullable()
  .transform((value) => (value ? value : null));

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida (HH:MM).');

/** 0 = domingo … 6 = sábado. */
const weekdaysSchema = z
  .array(z.number().int().min(0, 'Día inválido.').max(6, 'Día inválido.'))
  .min(1, 'Elegí al menos un día.')
  .refine((days) => new Set(days).size === days.length, 'Los días no pueden repetirse.')
  .transform((days) => [...days].sort((a, b) => a - b));

/** Minutos de anticipación del aviso push: 0 = a su hora, null = sin aviso. */
const notifyBeforeSchema = z
  .number()
  .int('Anticipación inválida.')
  .min(0, 'Anticipación inválida.')
  .max(1440, 'Anticipación inválida.')
  .nullable();

const recurrenceSchema = z.enum(RECURRENCES, { message: 'Repetición inválida.' });

export interface ReminderSchedule {
  date: string | null;
  time: string | null;
  recurrence: Recurrence;
  weekdays: number[] | null;
}

export interface ScheduleIssue {
  path: 'date' | 'time' | 'weekdays';
  message: string;
}

/** Reglas entre campos: las usan el alta, la edición (sobre el resultado completo) y la base. */
export function scheduleIssues(schedule: {
  date?: string | null;
  time?: string | null;
  recurrence?: Recurrence;
  weekdays?: number[] | null;
}): ScheduleIssue[] {
  const issues: ScheduleIssue[] = [];
  const recurrence = schedule.recurrence ?? 'none';
  if (recurrence !== 'none' && !schedule.date) {
    issues.push({
      path: 'date',
      message: 'Un recordatorio que se repite necesita fecha de inicio.',
    });
  }
  if (recurrence === 'weekly' && !schedule.weekdays?.length) {
    issues.push({ path: 'weekdays', message: 'Elegí al menos un día.' });
  }
  if (schedule.time && !schedule.date) {
    issues.push({ path: 'time', message: 'Para elegir una hora, elegí también la fecha.' });
  }
  return issues;
}

const fields = {
  title: titleSchema,
  notes: notesSchema,
  date: isoDateSchema.nullable(),
  time: timeSchema.nullable(),
  recurrence: recurrenceSchema,
  weekdays: weekdaysSchema.nullable(),
  notifyBeforeMinutes: notifyBeforeSchema,
  categoryId: z.uuid({ message: 'Elegí una categoría válida.' }).nullable(),
};

export const createReminderInputSchema = z
  .object({
    title: fields.title,
    notes: fields.notes.default(null),
    date: fields.date.default(null),
    time: fields.time.default(null),
    recurrence: fields.recurrence.default('none'),
    weekdays: fields.weekdays.default(null),
    // Sin enviar queda sin valor y la base aplica su default (0 = a su hora).
    notifyBeforeMinutes: fields.notifyBeforeMinutes.optional(),
    // Sin enviar queda sin categoría (la base deja NULL).
    categoryId: fields.categoryId.optional(),
  })
  .superRefine((value, ctx) => {
    for (const issue of scheduleIssues(value)) {
      ctx.addIssue({ code: 'custom', path: [issue.path], message: issue.message });
    }
  })
  .transform((value) => ({
    ...value,
    weekdays: value.recurrence === 'weekly' ? value.weekdays : null,
  }));
export type CreateReminderInput = z.input<typeof createReminderInputSchema>;

export const updateReminderInputSchema = z
  .object(fields)
  .partial()
  .superRefine((value, ctx) => {
    if (Object.keys(value).length === 0) {
      ctx.addIssue({ code: 'custom', message: 'No hay cambios para guardar.' });
    }
  });
export type UpdateReminderInput = z.input<typeof updateReminderInputSchema>;

export const completeReminderInputSchema = z.object({ date: isoDateSchema.optional() });
export const reminderDateQuerySchema = z.object({ date: isoDateSchema.optional() });

export const reminderSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  notes: z.string().nullable(),
  date: z.string().nullable(),
  time: z.string().nullable(),
  recurrence: recurrenceSchema,
  weekdays: z.array(z.number()).nullable(),
  /**
   * Minutos antes de su hora en que avisa por push (0 = a su hora, null = sin aviso).
   * Opcional en el contrato para no invalidar clientes y fixtures anteriores; el server siempre lo envía.
   */
  notifyBeforeMinutes: z.number().int().nullable().optional(),
  /** Categoría propia (CU-21) o `null` sin categoría. Opcional en el contrato por clientes y fixtures anteriores; el server siempre lo envía. */
  categoryId: z.uuid().nullable().optional(),
  /** Cuándo se marcó hecho un recordatorio que no se repite. */
  doneAt: z.string().nullable(),
  /** Ocurrencias tachadas entre 60 días atrás y 60 días adelante, ordenadas. */
  completions: z.array(z.string()),
});
export type Reminder = z.infer<typeof reminderSchema>;

export const reminderResponseSchema = z.object({ data: reminderSchema });
export const reminderListResponseSchema = z.object({
  data: z.array(reminderSchema),
  meta: z.object({ today: z.string() }),
});

const MAX_OCCURRENCE_STEPS = 100_000;

/** Ocurrencias en orden desde `from` (inclusive), con tope defensivo ante fechas o datos corruptos. */
function* occurrencesFrom(schedule: ReminderSchedule, from: string): Generator<string> {
  const { date, recurrence } = schedule;
  if (!date) return;
  if (recurrence === 'none') {
    if (date >= from) yield date;
    return;
  }
  const start = date > from ? date : from;
  if (recurrence === 'daily') {
    for (let day = start, steps = 0; steps < MAX_OCCURRENCE_STEPS; steps++) {
      yield day;
      const next = addDays(day, 1);
      if (next <= day) return;
      day = next;
    }
    return;
  }
  if (recurrence === 'weekly') {
    const weekdays = [
      ...new Set((schedule.weekdays ?? []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
    ];
    if (weekdays.length === 0) return;
    for (let day = start, steps = 0; steps < MAX_OCCURRENCE_STEPS; steps++) {
      if (weekdays.includes(weekdayOf(day))) yield day;
      const next = addDays(day, 1);
      if (next <= day) return;
      day = next;
    }
    return;
  }
  const anchorDay = Number(date.slice(8, 10));
  for (let month = start.slice(0, 7), steps = 0; steps < MAX_OCCURRENCE_STEPS; steps++) {
    const day = `${month}-${String(Math.min(anchorDay, daysInMonth(month))).padStart(2, '0')}`;
    if (day >= start) yield day;
    const next = shiftMonth(month, 1);
    if (next <= month) return;
    month = next;
  }
}

/** Fechas de ocurrencia dentro de `[from, to]` (inclusivo), en orden. */
export function occurrencesBetween(schedule: ReminderSchedule, from: string, to: string): string[] {
  if (from > to) return [];
  const result: string[] = [];
  for (const day of occurrencesFrom(schedule, from)) {
    if (day > to) break;
    result.push(day);
  }
  return result;
}

/** Primera ocurrencia en o después de `from`, o `null` si no queda ninguna. */
export function nextOccurrence(schedule: ReminderSchedule, from: string): string | null {
  for (const day of occurrencesFrom(schedule, from)) return day;
  return null;
}

export interface ReminderLike extends ReminderSchedule {
  id: string;
  doneAt: string | null;
  completions: string[];
}

export interface ReminderOccurrence<T extends ReminderLike> {
  reminder: T;
  /** Fecha de la ocurrencia (`null` en Sin fecha). */
  date: string | null;
  done: boolean;
}

export interface ReminderSections<T extends ReminderLike> {
  overdue: ReminderOccurrence<T>[];
  today: ReminderOccurrence<T>[];
  upcoming: ReminderOccurrence<T>[];
  undated: ReminderOccurrence<T>[];
}

function byDateThenTime<T extends ReminderLike>(
  a: ReminderOccurrence<T>,
  b: ReminderOccurrence<T>,
) {
  const byDate = (a.date ?? '').localeCompare(b.date ?? '');
  if (byDate !== 0) return byDate;
  return (a.reminder.time ?? '').localeCompare(b.reminder.time ?? '');
}

/** Reparte los recordatorios en las secciones del listado según "hoy" del usuario. */
export function classifyReminders<T extends ReminderLike>(
  reminders: T[],
  today: string,
): ReminderSections<T> {
  const sections: ReminderSections<T> = { overdue: [], today: [], upcoming: [], undated: [] };
  const tomorrow = addDays(today, 1);
  const horizon = addDays(today, UPCOMING_DAYS);

  for (const reminder of reminders) {
    const { date } = reminder;
    if (!date) {
      if (!reminder.doneAt) sections.undated.push({ reminder, date: null, done: false });
      continue;
    }

    if (reminder.recurrence === 'none') {
      const done = reminder.doneAt !== null;
      if (date === today) sections.today.push({ reminder, date, done });
      else if (!done && date < today) sections.overdue.push({ reminder, date, done });
      else if (!done && date > today) sections.upcoming.push({ reminder, date, done });
      continue;
    }

    const completed = new Set(reminder.completions);
    if (occurrencesBetween(reminder, today, today).length > 0) {
      sections.today.push({ reminder, date: today, done: completed.has(today) });
    }
    const pending = occurrencesBetween(reminder, addDays(today, -OVERDUE_DAYS), addDays(today, -1))
      .filter((day) => !completed.has(day))
      .at(-1);
    if (pending) sections.overdue.push({ reminder, date: pending, done: false });
    const next = nextOccurrence(reminder, tomorrow);
    if (next && next <= horizon) sections.upcoming.push({ reminder, date: next, done: false });
  }

  sections.overdue.sort(byDateThenTime);
  sections.today.sort(byDateThenTime);
  sections.upcoming.sort(byDateThenTime);
  return sections;
}

/** Un aviso se manda hasta este retraso: el tick corre cada 5 minutos (CU-18). */
export const ALERT_WINDOW_MINUTES = 15;
const ALERT_TICK_MINUTES = 5;

/** Un aviso con tanto retraso puede no salir: el próximo tick puede caer fuera de la ventana. */
export function reminderAlertMayBeMissed(at: Date, now: Date): boolean {
  return now.getTime() - at.getTime() >= (ALERT_WINDOW_MINUTES - ALERT_TICK_MINUTES) * 60_000;
}

/** Instante (ms) en que toca avisar una ocurrencia: su hora local menos la anticipación. */
export function reminderAlertAt(
  date: string,
  time: string,
  notifyBeforeMinutes: number,
  timeZone: string,
): number {
  return zonedDateTimeToUtc(date, time, timeZone).getTime() - notifyBeforeMinutes * 60_000;
}

export interface UpcomingReminderAlert {
  /** Próximo aviso que todavía puede salir (puede ser de hace menos de 15 minutos), o `null`. */
  at: Date | null;
  /** El aviso de hoy, o el único, ya no puede salir. */
  passed: boolean;
}

/** Qué aviso le queda a un recordatorio con fecha, hora y aviso, con la misma regla que el server. */
export function upcomingReminderAlert(
  schedule: ReminderSchedule & {
    date: string;
    time: string;
    notifyBeforeMinutes: number;
    completions?: string[];
  },
  timeZone: string,
  now: Date,
): UpcomingReminderAlert {
  const today = localDateTimeInTimeZone(timeZone, now).date;
  const limit = now.getTime() - ALERT_WINDOW_MINUTES * 60_000;
  // Con hasta un día de anticipación, el aviso de una ocurrencia de ayer todavía puede salir.
  const from = schedule.recurrence === 'none' ? schedule.date : addDays(today, -1);
  const completed = new Set(schedule.completions);
  let passed = false;
  for (const day of occurrencesFrom(schedule, from)) {
    if (completed.has(day)) continue;
    const at = reminderAlertAt(day, schedule.time, schedule.notifyBeforeMinutes, timeZone);
    if (at > limit) return { at: new Date(at), passed };
    passed ||=
      schedule.recurrence === 'none' ||
      day === today ||
      localDateTimeInTimeZone(timeZone, new Date(at)).date === today;
  }
  return { at: null, passed };
}
