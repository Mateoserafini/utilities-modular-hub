import type { Category, TransactionType } from '@hub/shared';
import { createCategoryInputSchema, updateCategoryInputSchema } from '@hub/shared';
import type { z } from 'zod';
import { getDb, isUniqueViolation } from '../../config/db';
import { ConflictError, NotFoundError } from '../../shared/errors/app-error';
import * as repo from './categories.repository';

type CreateInput = z.output<typeof createCategoryInputSchema>;
type UpdateInput = z.output<typeof updateCategoryInputSchema>;

const NOT_FOUND = 'Categoría no encontrada.';
const DUPLICATE = 'Ya tenés una categoría activa con ese nombre.';

export function toCategory(row: repo.CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    type: row.type as TransactionType,
    icon: row.icon as Category['icon'],
    color: row.color,
    isDefaultSeed: row.isDefaultSeed,
  };
}

async function guardDuplicate<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (err) {
    if (isUniqueViolation(err)) throw new ConflictError(DUPLICATE);
    throw err;
  }
}

export async function listCategories(userId: string, type?: TransactionType): Promise<Category[]> {
  return (await repo.listActive(getDb(), userId, type)).map(toCategory);
}

export async function createCategory(userId: string, input: CreateInput): Promise<Category> {
  return toCategory(await guardDuplicate(() => repo.insert(getDb(), userId, input)));
}

export async function updateCategory(
  userId: string,
  id: string,
  input: UpdateInput,
): Promise<Category> {
  const row = await guardDuplicate(() => repo.update(getDb(), userId, id, input));
  if (!row) throw new NotFoundError(NOT_FOUND);
  return toCategory(row);
}

/** Sin movimientos se borra; con historial se archiva para no romper reportes pasados. */
export async function deleteCategory(
  userId: string,
  id: string,
): Promise<{ id: string; result: 'deleted' | 'archived' }> {
  return getDb().transaction(async (tx) => {
    const row = await repo.findActive(tx, userId, id);
    if (!row) throw new NotFoundError(NOT_FOUND);
    if ((await repo.countTransactions(tx, id)) > 0) {
      await repo.archive(tx, id);
      return { id, result: 'archived' as const };
    }
    await repo.hardDelete(tx, id);
    return { id, result: 'deleted' as const };
  });
}
