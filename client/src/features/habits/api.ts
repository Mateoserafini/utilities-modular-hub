import {
  habitDeleteResponseSchema,
  habitListResponseSchema,
  habitResponseSchema,
  type CreateHabitInput,
  type Habit,
  type UpdateHabitInput,
} from '@hub/shared';
import { apiRequest } from '../../shared/api/http';

const BASE = '/api/v1/habits';

export async function fetchHabits(): Promise<Habit[]> {
  return (await apiRequest(BASE, { schema: habitListResponseSchema })).data;
}

export async function createHabit(input: CreateHabitInput): Promise<Habit> {
  return (await apiRequest(BASE, { method: 'POST', body: input, schema: habitResponseSchema }))
    .data;
}

export async function updateHabit(id: string, input: UpdateHabitInput): Promise<Habit> {
  return (
    await apiRequest(`${BASE}/${id}`, { method: 'PATCH', body: input, schema: habitResponseSchema })
  ).data;
}

export async function deleteHabit(id: string) {
  return (
    await apiRequest(`${BASE}/${id}`, { method: 'DELETE', schema: habitDeleteResponseSchema })
  ).data;
}

export async function toggleHabit(id: string, date?: string): Promise<Habit> {
  return (
    await apiRequest(`${BASE}/${id}/toggle`, {
      method: 'POST',
      body: date ? { date } : {},
      schema: habitResponseSchema,
    })
  ).data;
}
