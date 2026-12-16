import { ZodError } from 'zod';
import {
  QUIET_EQUAL_MESSAGE,
  QUIET_INCOMPLETE_MESSAGE,
  type NotificationPreferences,
  type UpdateNotificationPreferencesInput,
} from '@hub/shared';
import { getDb } from '../../config/db';
import * as repo from './preferences.repository';

export const DEFAULT_PREFERENCES: NotificationPreferences = {
  enabled: true,
  remindersEnabled: true,
  expensesNudgeEnabled: false,
  expensesNudgeTime: '21:00',
  habitsNudgeEnabled: false,
  habitsNudgeTime: '20:00',
  quietStart: null,
  quietEnd: null,
};

/** Postgres devuelve `TIME` como `HH:MM:SS`; la API usa `HH:MM`. */
const hhmm = (value: string | null) => (value === null ? null : value.slice(0, 5));

function toPreferences(row: repo.PreferencesValues): NotificationPreferences {
  return {
    enabled: row.enabled,
    remindersEnabled: row.remindersEnabled,
    expensesNudgeEnabled: row.expensesNudgeEnabled,
    expensesNudgeTime: hhmm(row.expensesNudgeTime)!,
    habitsNudgeEnabled: row.habitsNudgeEnabled,
    habitsNudgeTime: hhmm(row.habitsNudgeTime)!,
    quietStart: hhmm(row.quietStart),
    quietEnd: hhmm(row.quietEnd),
  };
}

function invalid(path: string, message: string): ZodError {
  return new ZodError([{ code: 'custom', path: [path], message }]);
}

export async function get(userId: string): Promise<NotificationPreferences> {
  const row = await repo.find(getDb(), userId);
  return row ? toPreferences(row) : DEFAULT_PREFERENCES;
}

export async function update(
  userId: string,
  input: UpdateNotificationPreferencesInput,
): Promise<NotificationPreferences> {
  const db = getDb();
  const changes = Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  );
  const merged: NotificationPreferences = { ...(await get(userId)), ...changes };
  if ((merged.quietStart === null) !== (merged.quietEnd === null)) {
    throw invalid('quietStart', QUIET_INCOMPLETE_MESSAGE);
  }
  if (merged.quietStart !== null && merged.quietStart === merged.quietEnd) {
    throw invalid('quietEnd', QUIET_EQUAL_MESSAGE);
  }
  return toPreferences(await repo.upsert(db, userId, merged));
}
