import {
  transactionListResponseSchema,
  transactionResponseSchema,
  type CreateTransactionInput,
  type Transaction,
  type UpdateTransactionInput,
} from '@hub/shared';
import { apiRequest } from '../../../shared/api/http';

const BASE = '/api/v1/expenses/transactions';

export async function fetchTransactions(month: string): Promise<Transaction[]> {
  const params = new URLSearchParams({ month });
  return (await apiRequest(`${BASE}?${params}`, { schema: transactionListResponseSchema })).data;
}

export async function createTransaction(input: CreateTransactionInput): Promise<Transaction> {
  return (
    await apiRequest(BASE, { method: 'POST', body: input, schema: transactionResponseSchema })
  ).data;
}

export async function updateTransaction(
  id: string,
  input: UpdateTransactionInput,
): Promise<Transaction> {
  return (
    await apiRequest(`${BASE}/${id}`, {
      method: 'PATCH',
      body: input,
      schema: transactionResponseSchema,
    })
  ).data;
}

export async function deleteTransaction(id: string): Promise<void> {
  await apiRequest(`${BASE}/${id}`, { method: 'DELETE' });
}
