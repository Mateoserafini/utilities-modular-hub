import { and, eq, exists, gt, gte, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import type { Executor } from '../../config/db';
import {
  habitLogs,
  habits,
  notificationDeliveries,
  notificationPreferences,
  pushSubscriptions,
  reminderCompletions,
  reminders,
  transactions,
  userModules,
  users,
} from '../../db/schema';
import { MAX_PUSH_FAILURES } from './notifications.repository';

export type DeliveryKind = 'reminder' | 'expenses_nudge' | 'habits_nudge';

/** Preferencias de avisos con los valores por defecto de CU-18 para quien no guardó ninguna. */
export interface AlertPreferences {
  enabled: boolean;
  remindersEnabled: boolean;
  expensesNudgeEnabled: boolean;
  expensesNudgeTime: string;
  habitsNudgeEnabled: boolean;
  habitsNudgeTime: string;
  quietStart: string | null;
  quietEnd: string | null;
}

export interface AlertUser {
  id: string;
  timezone: string;
  preferences: AlertPreferences;
}

const hhmm = (value: string | null | undefined) => (value ? value.slice(0, 5) : null);

/** Usuarios verificados y vigentes con al menos un dispositivo sano suscripto. */
export async function listAlertUsers(db: Executor, now: Date): Promise<AlertUser[]> {
  const rows = await db
    .select({ id: users.id, timezone: users.timezone, prefs: notificationPreferences })
    .from(users)
    .leftJoin(notificationPreferences, eq(notificationPreferences.userId, users.id))
    .where(
      and(
        eq(users.emailVerified, true),
        or(isNull(users.demoExpiresAt), gt(users.demoExpiresAt, now)),
        exists(
          db
            .select({ one: sql`1` })
            .from(pushSubscriptions)
            .where(
              and(
                eq(pushSubscriptions.userId, users.id),
                lt(pushSubscriptions.failureCount, MAX_PUSH_FAILURES),
              ),
            ),
        ),
      ),
    );
  return rows.map(({ id, timezone, prefs }) => ({
    id,
    timezone,
    preferences: {
      enabled: prefs?.enabled ?? true,
      remindersEnabled: prefs?.remindersEnabled ?? true,
      expensesNudgeEnabled: prefs?.expensesNudgeEnabled ?? false,
      expensesNudgeTime: hhmm(prefs?.expensesNudgeTime) ?? '21:00',
      habitsNudgeEnabled: prefs?.habitsNudgeEnabled ?? false,
      habitsNudgeTime: hhmm(prefs?.habitsNudgeTime) ?? '20:00',
      quietStart: hhmm(prefs?.quietStart),
      quietEnd: hhmm(prefs?.quietEnd),
    },
  }));
}

/** Usuarios que desactivaron el módulo (un usuario sin fila lo tiene activo). */
export async function usersWithModuleDisabled(
  db: Executor,
  moduleKey: string,
  userIds: string[],
): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await db
    .select({ userId: userModules.userId })
    .from(userModules)
    .where(
      and(
        eq(userModules.moduleKey, moduleKey),
        eq(userModules.enabled, false),
        inArray(userModules.userId, userIds),
      ),
    );
  return new Set(rows.map((r) => r.userId));
}

/**
 * Registra los avisos antes de enviarlos (`INSERT … ON CONFLICT DO NOTHING RETURNING`) y devuelve
 * solo los `refKey` nuevos: dos ticks a la vez nunca reclaman el mismo.
 */
export async function claimDeliveries(
  db: Executor,
  userId: string,
  kind: DeliveryKind,
  refKeys: string[],
  now: Date,
): Promise<string[]> {
  if (refKeys.length === 0) return [];
  const rows = await db
    .insert(notificationDeliveries)
    .values(refKeys.map((refKey) => ({ userId, kind, refKey, createdAt: now })))
    .onConflictDoNothing()
    .returning({ refKey: notificationDeliveries.refKey });
  return rows.map((r) => r.refKey);
}

/** Deshace el registro de avisos que no salieron, para que otro tick los reintente. */
export async function releaseDeliveries(
  db: Executor,
  userId: string,
  kind: DeliveryKind,
  refKeys: string[],
): Promise<void> {
  await db
    .delete(notificationDeliveries)
    .where(
      and(
        eq(notificationDeliveries.userId, userId),
        eq(notificationDeliveries.kind, kind),
        inArray(notificationDeliveries.refKey, refKeys),
      ),
    );
}

/** Cuándo se registró cada uno de estos avisos (solo los que existen). */
export async function deliveryTimes(
  db: Executor,
  userId: string,
  kind: DeliveryKind,
  refKeys: string[],
): Promise<Map<string, Date>> {
  if (refKeys.length === 0) return new Map();
  const rows = await db
    .select({ refKey: notificationDeliveries.refKey, createdAt: notificationDeliveries.createdAt })
    .from(notificationDeliveries)
    .where(
      and(
        eq(notificationDeliveries.userId, userId),
        eq(notificationDeliveries.kind, kind),
        inArray(notificationDeliveries.refKey, refKeys),
      ),
    );
  return new Map(rows.map((r) => [r.refKey, r.createdAt]));
}

/** Borra los avisos registrados antes de `before`. */
export async function purgeDeliveriesBefore(db: Executor, before: Date): Promise<void> {
  await db.delete(notificationDeliveries).where(lt(notificationDeliveries.createdAt, before));
}

/** Recordatorios del usuario con fecha, hora y aviso (`notify_before_minutes` no nulo). */
export function listAlertableReminders(db: Executor, userId: string) {
  return db
    .select()
    .from(reminders)
    .where(
      and(
        eq(reminders.userId, userId),
        sql`${reminders.time} IS NOT NULL`,
        sql`${reminders.date} IS NOT NULL`,
        sql`${reminders.notifyBeforeMinutes} IS NOT NULL`,
      ),
    );
}

/** `reminderId:fecha` de las ocurrencias tachadas dentro de `[from, to]`. */
export async function completedOccurrences(
  db: Executor,
  reminderIds: string[],
  from: string,
  to: string,
): Promise<Set<string>> {
  if (reminderIds.length === 0) return new Set();
  const rows = await db
    .select({
      reminderId: reminderCompletions.reminderId,
      occurrenceDate: reminderCompletions.occurrenceDate,
    })
    .from(reminderCompletions)
    .where(
      and(
        inArray(reminderCompletions.reminderId, reminderIds),
        gte(reminderCompletions.occurrenceDate, from),
        lte(reminderCompletions.occurrenceDate, to),
      ),
    );
  return new Set(rows.map((r) => `${r.reminderId}:${r.occurrenceDate}`));
}

export async function hasExpenseOn(db: Executor, userId: string, date: string): Promise<boolean> {
  const [row] = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.type, 'expense'),
        eq(transactions.occurredAt, date),
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** Hábitos activos del usuario y si hoy están cumplidos. */
export function activeHabitsWithLog(db: Executor, userId: string, date: string) {
  return db
    .select({
      id: habits.id,
      frequencyType: habits.frequencyType,
      targetDays: habits.targetDays,
      completedToday: sql<boolean>`coalesce(${habitLogs.completed}, false)`,
    })
    .from(habits)
    .leftJoin(habitLogs, and(eq(habitLogs.habitId, habits.id), eq(habitLogs.logDate, date)))
    .where(and(eq(habits.userId, userId), sql`${habits.archivedAt} IS NULL`));
}
