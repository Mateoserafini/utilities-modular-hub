import type {
  createReminderCategoryInputSchema,
  ReminderCategory,
  updateReminderCategoryInputSchema,
} from '@hub/shared';
import type { z } from 'zod';
import { getDb, isUniqueViolation } from '../../config/db';
import { ConflictError, NotFoundError } from '../../core/errors/app-error';
import * as repo from './categories.repository';

type CreateInput = z.output<typeof createReminderCategoryInputSchema>;
type UpdateInput = z.output<typeof updateReminderCategoryInputSchema>;

const NOT_FOUND = 'Categoría no encontrada.';
const DUPLICATE = 'Ya tenés una categoría con ese nombre.';

function toCategory(row: repo.ReminderCategoryRow): ReminderCategory {
  return { id: row.id, name: row.name, color: row.color };
}

async function guardDuplicate<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (err) {
    if (isUniqueViolation(err)) throw new ConflictError(DUPLICATE);
    throw err;
  }
}

export async function listCategories(userId: string): Promise<ReminderCategory[]> {
  return (await repo.listByUser(getDb(), userId)).map(toCategory);
}

export async function createCategory(
  userId: string,
  input: CreateInput,
): Promise<ReminderCategory> {
  return toCategory(await guardDuplicate(() => repo.insert(getDb(), userId, input)));
}

export async function updateCategory(
  userId: string,
  id: string,
  input: UpdateInput,
): Promise<ReminderCategory> {
  const row = await guardDuplicate(() => repo.update(getDb(), userId, id, input));
  if (!row) throw new NotFoundError(NOT_FOUND);
  return toCategory(row);
}

/** Borrado físico: la FK `ON DELETE SET NULL` deja sus recordatorios sin categoría. */
export async function deleteCategory(userId: string, id: string): Promise<void> {
  if (!(await repo.remove(getDb(), userId, id))) throw new NotFoundError(NOT_FOUND);
}
