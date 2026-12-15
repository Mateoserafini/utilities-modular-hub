import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateReminderInput, Reminder } from '@hub/shared';
import * as api from './api';

export const REMINDERS_KEY = ['reminders'] as const;

export function useReminders() {
  return useQuery({ queryKey: REMINDERS_KEY, queryFn: api.fetchReminders });
}

/** Reemplaza el recordatorio actualizado en la lista sin volver a pedirla entera. */
function useReplace() {
  const client = useQueryClient();
  return (reminder: Reminder) =>
    client.setQueryData<api.RemindersState>(REMINDERS_KEY, (state) =>
      state
        ? {
            ...state,
            reminders: state.reminders.map((r) => (r.id === reminder.id ? reminder : r)),
          }
        : state,
    );
}

export function useCreateReminder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateReminderInput) => api.createReminder(input),
    onSuccess: () => client.invalidateQueries({ queryKey: REMINDERS_KEY }),
  });
}

export function useUpdateReminder() {
  const replace = useReplace();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: CreateReminderInput }) =>
      api.updateReminder(id, input),
    onSuccess: replace,
  });
}

export function useDeleteReminder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteReminder(id),
    onSuccess: () => client.invalidateQueries({ queryKey: REMINDERS_KEY }),
  });
}

/** Tacha o destilda una ocurrencia (`date`) o un recordatorio que no se repite (sin `date`). */
export function useToggleReminder() {
  const replace = useReplace();
  return useMutation({
    mutationFn: ({ id, date, done }: { id: string; date?: string; done: boolean }) =>
      done ? api.undoReminder(id, date) : api.completeReminder(id, date),
    onSuccess: replace,
  });
}
