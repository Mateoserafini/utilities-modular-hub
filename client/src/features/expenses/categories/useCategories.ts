import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateCategoryInput, UpdateCategoryInput } from '@hub/shared';
import * as api from './api';

export const CATEGORIES_KEY = ['expenses', 'categories'] as const;

export function useCategories() {
  return useQuery({ queryKey: CATEGORIES_KEY, queryFn: api.fetchCategories });
}

function useInvalidateExpenses() {
  const client = useQueryClient();
  // Invalida categorías, movimientos y reportes mensuales al cambiar o borrar una categoría.
  return () => client.invalidateQueries({ queryKey: ['expenses'] });
}

export function useCreateCategory() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: (input: CreateCategoryInput) => api.createCategory(input),
    onSuccess: invalidate,
  });
}

export function useUpdateCategory() {
  const invalidate = useInvalidateExpenses();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateCategoryInput }) =>
      api.updateCategory(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteCategory() {
  const invalidate = useInvalidateExpenses();
  return useMutation({ mutationFn: (id: string) => api.deleteCategory(id), onSuccess: invalidate });
}
