import {
  reminderCategoryListResponseSchema,
  reminderCategoryResponseSchema,
  type CreateReminderCategoryInput,
  type ReminderCategory,
  type UpdateReminderCategoryInput,
} from '@hub/shared';
import { apiRequest } from '../../../core/api/http';

const BASE = '/api/v1/reminders/categories';

export async function fetchReminderCategories(): Promise<ReminderCategory[]> {
  return (await apiRequest(BASE, { schema: reminderCategoryListResponseSchema })).data;
}

export async function createReminderCategory(
  input: CreateReminderCategoryInput,
): Promise<ReminderCategory> {
  return (
    await apiRequest(BASE, { method: 'POST', body: input, schema: reminderCategoryResponseSchema })
  ).data;
}

export async function updateReminderCategory(
  id: string,
  input: UpdateReminderCategoryInput,
): Promise<ReminderCategory> {
  return (
    await apiRequest(`${BASE}/${id}`, {
      method: 'PATCH',
      body: input,
      schema: reminderCategoryResponseSchema,
    })
  ).data;
}

export async function deleteReminderCategory(id: string): Promise<void> {
  await apiRequest(`${BASE}/${id}`, { method: 'DELETE' });
}
