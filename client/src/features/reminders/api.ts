import {
  reminderListResponseSchema,
  reminderResponseSchema,
  type CreateReminderInput,
  type Reminder,
  type UpdateReminderInput,
} from '@hub/shared';
import { apiRequest } from '../../core/api/http';

const BASE = '/api/v1/reminders';

export interface RemindersState {
  reminders: Reminder[];
  /** "Hoy" del usuario según su zona horaria, calculado por el server. */
  today: string;
}

export async function fetchReminders(): Promise<RemindersState> {
  const { data, meta } = await apiRequest(BASE, { schema: reminderListResponseSchema });
  return { reminders: data, today: meta.today };
}

/** Lista con las marcas de `[from, to]` (inclusivo, hasta 62 días) en lugar de la ventana de 60 días. */
export async function fetchReminderRange(from: string, to: string): Promise<RemindersState> {
  const { data, meta } = await apiRequest(`${BASE}?from=${from}&to=${to}`, {
    schema: reminderListResponseSchema,
  });
  return { reminders: data, today: meta.today };
}

export async function createReminder(input: CreateReminderInput): Promise<Reminder> {
  return (await apiRequest(BASE, { method: 'POST', body: input, schema: reminderResponseSchema }))
    .data;
}

export async function updateReminder(id: string, input: UpdateReminderInput): Promise<Reminder> {
  return (
    await apiRequest(`${BASE}/${id}`, {
      method: 'PATCH',
      body: input,
      schema: reminderResponseSchema,
    })
  ).data;
}

export async function deleteReminder(id: string): Promise<void> {
  await apiRequest(`${BASE}/${id}`, { method: 'DELETE' });
}

/** Tacha la ocurrencia `date` (o marca hecho un recordatorio que no se repite). */
export async function completeReminder(id: string, date?: string): Promise<Reminder> {
  return (
    await apiRequest(`${BASE}/${id}/complete`, {
      method: 'POST',
      body: date ? { date } : {},
      schema: reminderResponseSchema,
    })
  ).data;
}

export async function undoReminder(id: string, date?: string): Promise<Reminder> {
  const query = date ? `?date=${encodeURIComponent(date)}` : '';
  return (
    await apiRequest(`${BASE}/${id}/complete${query}`, {
      method: 'DELETE',
      schema: reminderResponseSchema,
    })
  ).data;
}
