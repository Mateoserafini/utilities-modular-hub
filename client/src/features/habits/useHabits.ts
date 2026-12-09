import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateHabitInput, Habit, UpdateHabitInput } from '@hub/shared';
import * as api from './api';

export const HABITS_KEY = ['habits'] as const;

export function useHabits() {
  return useQuery({ queryKey: HABITS_KEY, queryFn: api.fetchHabits });
}

/** Reemplaza el hábito actualizado en la lista sin volver a pedirla entera. */
function useReplace() {
  const client = useQueryClient();
  return (habit: Habit) =>
    client.setQueryData<Habit[]>(HABITS_KEY, (list) =>
      list ? list.map((h) => (h.id === habit.id ? habit : h)) : list,
    );
}

export function useToggleHabit() {
  const replace = useReplace();
  return useMutation({
    mutationFn: ({ id, date }: { id: string; date?: string }) => api.toggleHabit(id, date),
    onSuccess: replace,
  });
}

export function useCreateHabit() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateHabitInput) => api.createHabit(input),
    onSuccess: () => client.invalidateQueries({ queryKey: HABITS_KEY }),
  });
}

export function useUpdateHabit() {
  const replace = useReplace();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateHabitInput }) =>
      api.updateHabit(id, input),
    onSuccess: replace,
  });
}

export function useDeleteHabit() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteHabit(id),
    onSuccess: () => client.invalidateQueries({ queryKey: HABITS_KEY }),
  });
}
