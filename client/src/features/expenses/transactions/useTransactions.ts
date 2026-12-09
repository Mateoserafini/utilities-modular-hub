import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateTransactionInput, UpdateTransactionInput } from '@hub/shared';
import * as api from './api';

export const transactionsKey = (month: string) => ['expenses', 'transactions', month] as const;

export function useTransactions(month: string) {
  return useQuery({
    queryKey: transactionsKey(month),
    queryFn: () => api.fetchTransactions(month),
  });
}

function useInvalidate() {
  const client = useQueryClient();
  // Invalida todo lo de gastos: listados de cualquier mes y, desde M8, los reportes.
  return () => client.invalidateQueries({ queryKey: ['expenses'] });
}

export function useCreateTransaction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: CreateTransactionInput) => api.createTransaction(input),
    onSuccess: invalidate,
  });
}

export function useUpdateTransaction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateTransactionInput }) =>
      api.updateTransaction(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteTransaction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.deleteTransaction(id),
    onSuccess: invalidate,
  });
}
