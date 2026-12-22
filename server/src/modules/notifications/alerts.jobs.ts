import { createHash } from 'node:crypto';
import {
  ALERT_WINDOW_MINUTES,
  addDays,
  localDateTimeInTimeZone,
  occurrencesBetween,
  reminderAlertAt,
  type FrequencyType,
  type Recurrence,
  zonedDateTimeToUtc,
} from '@hub/shared';
import { getDb } from '../../config/db';
import { isTargetDay } from '../habits/streaks';
import * as repo from './alerts.repository';
import { pruneFailed } from './notifications.repository';
import {
  errorName,
  mapWithConcurrency,
  sendToUser,
  type TickContext,
} from './notifications.service';
import type { PushPayload } from './push-sender';

/** Ventana de cada aviso: el tick corre cada 5 minutos, así que se tolera hasta este retraso. */
const WINDOW_MINUTES = ALERT_WINDOW_MINUTES;
/** Un recordatorio tarde todavía sirve (el cuerpo lleva la hora): el teléfono puede tardar en despertar. */
const REMINDER_TTL_SECONDS = 6 * 60 * 60;
const MINUTE_MS = 60_000;
const DELIVERY_RETENTION_DAYS = 30;
const USER_CONCURRENCY = 5;
const USER_TIMEOUT_MS = 10_000;
const MAX_GROUPED_TITLES = 3;
const MAX_GROUPED_BODY_CHARS = 240;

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
  const candidates = (await repo.listAlertUsers(db, ctx.now)).filter(
    (user) => user.preferences.enabled && user.preferences[flag],
  );
  const disabled = await repo.usersWithModuleDisabled(
    db,
    moduleKey,
    candidates.map((user) => user.id),
  );
  return candidates.filter((user) => !disabled.has(user.id));
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('TimeoutError')), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Corre el aviso de cada usuario con concurrencia y tiempo acotados: si uno falla (la base, una
 * zona horaria inválida o un timeout), se loguea solo el tipo de error y los demás siguen.
 */
async function eachUser(
  job: string,
  users: repo.AlertUser[],
  run: (user: repo.AlertUser) => Promise<void>,
): Promise<void> {
  await mapWithConcurrency(users, USER_CONCURRENCY, async (user) => {
    try {
      await withTimeout(run(user), USER_TIMEOUT_MS);
    } catch (error) {
      console.warn(
        JSON.stringify({ event: 'notifications.user_failed', job, error: errorName(error) }),
      );
    }
  });
}

/**
 * Envía un aviso ya registrado. Si ningún dispositivo lo aceptó por una falla pasajera, borra el
 * registro: el próximo tick lo reintenta mientras siga dentro de su ventana. Antes deja una marca
 * `retry:<clave>`, para que un aviso sume a lo sumo una falla por dispositivo.
 */
async function sendClaimed(
  ctx: TickContext,
  userId: string,
  kind: repo.DeliveryKind,
  refKeys: string[],
  payload: PushPayload,
  ttl: number,
): Promise<void> {
  const db = getDb();
  const marks = refKeys.map((refKey) => `retry:${refKey}`);
  const retried = await repo.deliveryTimes(db, userId, kind, marks);
  // Un envío agrupado suma si lleva al menos un aviso que todavía no se había intentado.
  const countFailures = retried.size < refKeys.length;
  const { retryable } = await sendToUser(
    userId,
    payload,
    { ttl, urgency: 'high' },
    ctx.sender!,
    countFailures,
  );
  if (!retryable) return;
  await repo.claimDeliveries(db, userId, kind, marks, ctx.now);
  await repo.releaseDeliveries(db, userId, kind, refKeys);
}

interface DueReminder {
  /** Clave del aviso: cambia si cambia la hora o la anticipación, y entonces avisa de nuevo. */
  ref: string;
  /** Clave anterior (`id:fecha`), con la que pudo quedar registrado antes de desplegar. */
  legacyRef: string;
  title: string;
  time: string;
  alertAt: number;
}

async function dueReminders(user: repo.AlertUser, now: Date): Promise<DueReminder[]> {
  const db = getDb();
  const today = localDateTimeInTimeZone(user.timezone, now).date;
  // Con hasta un día de anticipación, en días de adelanto DST (23 h) el aviso de 24 h puede caer
  // 2 días calendario antes; pasada la medianoche local, de una ocurrencia de ayer.
  const from = addDays(today, -1);
  const to = addDays(today, 2);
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
      const occurrence = `${row.id}:${date}`;
      if (completed.has(occurrence)) continue;
      const alertAt = reminderAlertAt(date, time, row.notifyBeforeMinutes!, user.timezone);
      if (alertAt > windowStart && alertAt <= now.getTime()) {
        const ref = `${occurrence}:${time}:${row.notifyBeforeMinutes}`;
        due.push({ ref, legacyRef: occurrence, title: row.title, time, alertAt });
      }
    }
  }
  // Transición de la clave anterior: cuenta solo si se registró cuando este aviso ya tocaba (si es
  // anterior, era de otra hora). Se puede quitar un día después de desplegar.
  const legacy = await repo.deliveryTimes(
    db,
    user.id,
    'reminder',
    due.map((item) => item.legacyRef),
  );
  return due
    .filter((item) => !((legacy.get(item.legacyRef)?.getTime() ?? -Infinity) >= item.alertAt))
    .sort((a, b) => a.alertAt - b.alertAt || a.title.localeCompare(b.title));
}

/** Mantiene el cuerpo agrupado muy por debajo del límite de 4 KB de Web Push (RFC 8291). */
function formatGroupedBody(items: DueReminder[]): string {
  const shown: string[] = [];
  let length = 0;
  for (const item of items) {
    if (shown.length >= MAX_GROUPED_TITLES) break;
    const sep = shown.length > 0 ? 3 : 0;
    if (shown.length > 0 && length + sep + item.title.length > MAX_GROUPED_BODY_CHARS - 20) {
      break;
    }
    const title =
      shown.length === 0 && item.title.length > MAX_GROUPED_BODY_CHARS - 20
        ? `${item.title.slice(0, MAX_GROUPED_BODY_CHARS - 21)}…`
        : item.title;
    shown.push(title);
    length += sep + title.length;
  }
  const remaining = items.length - shown.length;
  const head = shown.join(' · ');
  return remaining > 0 ? `${head} y ${remaining} más` : head;
}

/** El mismo grupo de avisos da siempre el mismo `tag`. */
function reminderTag(refKeys: string[]): string {
  const hash = createHash('sha256').update([...refKeys].sort().join('|')).digest('hex');
  return `reminder-${hash.slice(0, 16)}`;
}

/** Recordatorios con hora cuyo aviso cae en los últimos 15 minutos; una sola notificación por usuario. */
export async function reminderAlertsJob(ctx: TickContext): Promise<void> {
  const users = await alertUsers(ctx, 'reminders', 'remindersEnabled');
  await eachUser('reminderAlertsJob', users, async (user) => {
    const due = await dueReminders(user, ctx.now);
    if (due.length === 0) return;
    const claimed = await repo.claimDeliveries(
      getDb(),
      user.id,
      'reminder',
      due.map((item) => item.ref),
      ctx.now,
    );
    const fresh = new Set(claimed);
    const toSend = due.filter((item) => fresh.has(item.ref));
    const [first] = toSend;
    if (!first) return;
    const payload: PushPayload =
      toSend.length === 1
        ? { title: 'Recordatorio', body: `${first.title} · ${first.time}`, url: '/reminders' }
        : {
            title: `${toSend.length} recordatorios`,
            body: formatGroupedBody(toSend),
            url: '/reminders',
          };
    await sendClaimed(
      ctx,
      user.id,
      'reminder',
      claimed,
      { ...payload, tag: reminderTag(claimed) },
      REMINDER_TTL_SECONDS,
    );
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
  // Guardado más allá de su día, el empujoncito ya no tiene sentido.
  const endOfDay = zonedDateTimeToUtc(addDays(local.date, 1), '00:00', user.timezone);
  const ttl = Math.floor((endOfDay.getTime() - ctx.now.getTime()) / 1000);
  const tag = kind.replace('_', '-');
  await sendClaimed(ctx, user.id, kind, fresh, { ...payload, tag }, ttl);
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

/** Borra los registros de avisos de más de 30 días y poda suscripciones rotas (no necesita envío). */
export async function purgeDeliveriesJob(ctx: TickContext): Promise<void> {
  const db = getDb();
  const cutoff = new Date(ctx.now.getTime() - DELIVERY_RETENTION_DAYS * 24 * 60 * MINUTE_MS);
  await repo.purgeDeliveriesBefore(db, cutoff);
  await pruneFailed(db);
}
