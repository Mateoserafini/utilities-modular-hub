import {
  categoryDeleteResponseSchema,
  categoryListResponseSchema,
  categoryResponseSchema,
  type Category,
  type CreateCategoryInput,
  type UpdateCategoryInput,
} from '@hub/shared';
import { apiRequest } from '../../../shared/api/http';

const BASE = '/api/v1/expenses/categories';

export async function fetchCategories(): Promise<Category[]> {
  return (await apiRequest(BASE, { schema: categoryListResponseSchema })).data;
}

export async function createCategory(input: CreateCategoryInput): Promise<Category> {
  return (await apiRequest(BASE, { method: 'POST', body: input, schema: categoryResponseSchema }))
    .data;
}

export async function updateCategory(id: string, input: UpdateCategoryInput): Promise<Category> {
  return (
    await apiRequest(`${BASE}/${id}`, {
      method: 'PATCH',
      body: input,
      schema: categoryResponseSchema,
    })
  ).data;
}

export async function deleteCategory(id: string) {
  return (
    await apiRequest(`${BASE}/${id}`, { method: 'DELETE', schema: categoryDeleteResponseSchema })
  ).data;
}
