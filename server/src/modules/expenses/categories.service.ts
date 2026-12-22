import type { Category, TransactionType } from '@hub/shared';
import { createCategoryInputSchema, updateCategoryInputSchema } from '@hub/shared';
import type { z } from 'zod';
import { getDb, isForeignKeyViolation, isUniqueViolation } from '../../config/db';
import { ConflictError, NotFoundError } from '../../core/errors/app-error';
import * as repo from './categories.repository';

type CreateInput = z.output<typeof createCategoryInputSchema>;
type UpdateInput = z.output<typeof updateCategoryInputSchema>;

const NOT_FOUND = 'Categoría no encontrada.';
const DUPLICATE = 'Ya tenés una categoría activa con ese nombre.';
const IN_USE = 'La categoría recibió un movimiento mientras se eliminaba. Volvé a intentar.';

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
    if ((await repo.countTransactions(tx, userId, id)) > 0) {
      await repo.archive(tx, userId, id);
      return { id, result: 'archived' as const };
    }
    try {
      await repo.hardDelete(tx, userId, id);
    } catch (err) {
      // Entró un movimiento entre el conteo y el borrado; al reintentar se archiva.
      if (isForeignKeyViolation(err, 'transactions_category_id_expense_categories_id_fk')) {
        throw new ConflictError(IN_USE);
      }
      throw err;
    }
    return { id, result: 'deleted' as const };
  });
}
