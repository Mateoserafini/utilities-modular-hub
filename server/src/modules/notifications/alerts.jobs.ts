import {
  addDays,
  localDateTimeInTimeZone,
  occurrencesBetween,
  zonedDateTimeToUtc,
  type FrequencyType,
  type Recurrence,
} from '@hub/shared';
import { getDb } from '../../config/db';
import { isTargetDay } from '../habits/streaks';
import * as repo from './alerts.repository';
import { sendToUser, type TickContext } from './notifications.service';
import type { PushPayload } from './push-sender';

/** Ventana de cada aviso: el tick corre cada 5 minutos, así que se tolera hasta este retraso. */
const WINDOW_MINUTES = 15;
const MINUTE_MS = 60_000;
const DELIVERY_RETENTION_DAYS = 30;

type PreferenceFlag = 'remindersEnabled' | 'expensesNudgeEnabled' | 'habitsNudgeEnabled';

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Horario silencioso `[inicio, fin)`; si el fin es menor que el inicio cruza la medianoche. */
function inQuietHours(time: string, start: string | null, end: string | null): boolean {
  if (!start || !end) return false;
  const [t, s, e] = [toMinutes(time), toMinutes(start), toMinutes(end)];
  return s <= e ? t >= s && t < e : t >= s || t < e;
}

/** La hora local cae en `[nudgeTime, nudgeTime + 15 min)`. */
function inNudgeWindow(time: string, nudgeTime: string): boolean {
  const offset = toMinutes(time) - toMinutes(nudgeTime);
  return offset >= 0 && offset < WINDOW_MINUTES;
}

/**
 * Usuarios a los que puede llegarles este tipo de aviso. Sin envío configurado no hay ninguno:
 * las tareas de envío no hacen nada ni registran nada.
 */
async function alertUsers(
  ctx: TickContext,
  moduleKey: string,
  flag: PreferenceFlag,
): Promise<repo.AlertUser[]> {
  if (!ctx.sender) return [];
  const db = getDb();
  const candidates = (await repo.listAlertUsers(db)).filter(
    (user) => user.preferences.enabled && user.preferences[flag],
  );
  const disabled = await repo.usersWithModuleDisabled(
    db,
    moduleKey,
    candidates.map((user) => user.id),
  );
  return candidates.filter((user) => !disabled.has(user.id));
}

/**
 * Corre el aviso de cada usuario por separado: si uno falla (la base, una zona horaria inválida),
 * se loguea solo el tipo de error y los demás siguen.
 */
async function eachUser(
  job: string,
  users: repo.AlertUser[],
  run: (user: repo.AlertUser) => Promise<void>,
): Promise<void> {
  for (const user of users) {
    try {
      await run(user);
    } catch (error) {
      const name = error instanceof Error ? error.name : 'unknown';
      console.warn(JSON.stringify({ event: 'notifications.user_failed', job, error: name }));
    }
  }
}

interface DueReminder {
  ref: string;
  title: string;
  time: string;
  alertAt: number;
}

async function dueReminders(user: repo.AlertUser, now: Date): Promise<DueReminder[]> {
  const db = getDb();
  const today = localDateTimeInTimeZone(user.timezone, now).date;
  // Con hasta un día de anticipación, el aviso de hoy puede ser de una ocurrencia de mañana;
  // pasada la medianoche local, de una de ayer.
  const from = addDays(today, -1);
  const to = addDays(today, 1);
  const rows = await repo.listAlertableReminders(db, user.id);
  const completed = await repo.completedOccurrences(
    db,
    rows.map((row) => row.id),
    from,
    to,
  );
  const windowStart = now.getTime() - WINDOW_MINUTES * MINUTE_MS;
  const due: DueReminder[] = [];
  for (const row of rows) {
    if (row.recurrence === 'none' && row.doneAt) continue;
    const time = row.time!.slice(0, 5);
    const schedule = {
      date: row.date,
      time,
      recurrence: row.recurrence as Recurrence,
      weekdays: row.weekdays,
    };
    for (const date of occurrencesBetween(schedule, from, to)) {
      const ref = `${row.id}:${date}`;
      if (completed.has(ref)) continue;
      const alertAt =
        zonedDateTimeToUtc(date, time, user.timezone).getTime() -
        row.notifyBeforeMinutes! * MINUTE_MS;
      if (alertAt > windowStart && alertAt <= now.getTime()) {
        due.push({ ref, title: row.title, time, alertAt });
      }
    }
  }
  return due.sort((a, b) => a.alertAt - b.alertAt || a.title.localeCompare(b.title));
}

/** Recordatorios con hora cuyo aviso cae en los últimos 15 minutos; una sola notificación por usuario. */
export async function reminderAlertsJob(ctx: TickContext): Promise<void> {
  const users = await alertUsers(ctx, 'reminders', 'remindersEnabled');
  await eachUser('reminderAlertsJob', users, async (user) => {
    const due = await dueReminders(user, ctx.now);
    if (due.length === 0) return;
    const fresh = new Set(
      await repo.claimDeliveries(
        getDb(),
        user.id,
        'reminder',
        due.map((item) => item.ref),
        ctx.now,
      ),
    );
    const toSend = due.filter((item) => fresh.has(item.ref));
    const [first] = toSend;
    if (!first) return;
    const payload: PushPayload =
      toSend.length === 1
        ? { title: 'Recordatorio', body: `${first.title} · ${first.time}`, url: '/reminders' }
        : {
            title: `${toSend.length} recordatorios`,
            body: toSend.map((item) => item.title).join(' · '),
            url: '/reminders',
          };
    await sendToUser(user.id, payload, ctx.sender!);
  });
}

/** Un empujoncito por día: ventana, horario silencioso y condición se revisan antes de registrarlo. */
async function nudge(
  ctx: TickContext,
  user: repo.AlertUser,
  kind: repo.DeliveryKind,
  nudgeTime: string,
  message: (today: string) => Promise<PushPayload | null>,
): Promise<void> {
  const local = localDateTimeInTimeZone(user.timezone, ctx.now);
  if (!inNudgeWindow(local.time, nudgeTime)) return;
  if (inQuietHours(local.time, user.preferences.quietStart, user.preferences.quietEnd)) return;
  const payload = await message(local.date);
  if (!payload) return;
  const fresh = await repo.claimDeliveries(getDb(), user.id, kind, [local.date], ctx.now);
  if (fresh.length === 0) return;
  await sendToUser(user.id, payload, ctx.sender!);
}

/** "¿Gastaste algo hoy?" si no hay ningún gasto con fecha de hoy. */
export async function expensesNudgeJob(ctx: TickContext): Promise<void> {
  const users = await alertUsers(ctx, 'expenses', 'expensesNudgeEnabled');
  await eachUser('expensesNudgeJob', users, (user) =>
    nudge(ctx, user, 'expenses_nudge', user.preferences.expensesNudgeTime, async (today) =>
      (await repo.hasExpenseOn(getDb(), user.id, today))
        ? null
        : { title: 'Gastos', body: '¿Gastaste algo hoy? Anotalo en un toque.', url: '/expenses' },
    ),
  );
}

/** "Te faltan N hábitos de hoy." si quedan hábitos de hoy sin marcar. */
export async function habitsNudgeJob(ctx: TickContext): Promise<void> {
  const users = await alertUsers(ctx, 'habits', 'habitsNudgeEnabled');
  await eachUser('habitsNudgeJob', users, (user) =>
    nudge(ctx, user, 'habits_nudge', user.preferences.habitsNudgeTime, async (today) => {
      const rows = await repo.activeHabitsWithLog(getDb(), user.id, today);
      const pending = rows.filter(
        (habit) =>
          !habit.completedToday &&
          isTargetDay(
            { frequencyType: habit.frequencyType as FrequencyType, targetDays: habit.targetDays },
            today,
          ),
      ).length;
      if (pending === 0) return null;
      return {
        title: 'Hábitos',
        body: pending === 1 ? 'Te falta 1 hábito de hoy.' : `Te faltan ${pending} hábitos de hoy.`,
        url: '/habits',
      };
    }),
  );
}

/** Borra los registros de avisos de más de 30 días (no necesita envío). */
export async function purgeDeliveriesJob(ctx: TickContext): Promise<void> {
  const cutoff = new Date(ctx.now.getTime() - DELIVERY_RETENTION_DAYS * 24 * 60 * MINUTE_MS);
  await repo.purgeDeliveriesBefore(getDb(), cutoff);
}
