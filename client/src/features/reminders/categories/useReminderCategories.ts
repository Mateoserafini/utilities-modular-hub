import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateReminderCategoryInput, UpdateReminderCategoryInput } from '@hub/shared';
import { REMINDERS_KEY } from '../useReminders';
import * as api from './api';

/**
 * No cuelga de REMINDERS_KEY a propósito: crear, tachar o editar un recordatorio no vuelve a pedir las
 * categorías, y renombrar o recolorear una no vuelve a pedir los recordatorios (solo traen `categoryId`).
 */
export const REMINDER_CATEGORIES_KEY = ['reminder-categories'] as const;

export function useReminderCategories() {
  return useQuery({ queryKey: REMINDER_CATEGORIES_KEY, queryFn: api.fetchReminderCategories });
}

export function useCreateReminderCategory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateReminderCategoryInput) => api.createReminderCategory(input),
    onSuccess: () => client.invalidateQueries({ queryKey: REMINDER_CATEGORIES_KEY }),
  });
}

export function useUpdateReminderCategory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateReminderCategoryInput }) =>
      api.updateReminderCategory(id, input),
    onSuccess: () => client.invalidateQueries({ queryKey: REMINDER_CATEGORIES_KEY }),
  });
}

/** Sus recordatorios quedan sin categoría: también se vuelven a pedir (lista y rangos del calendario). */
export function useDeleteReminderCategory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteReminderCategory(id),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: REMINDER_CATEGORIES_KEY }),
        client.invalidateQueries({ queryKey: REMINDERS_KEY }),
      ]),
  });
}
