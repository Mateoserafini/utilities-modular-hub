import { and, asc, count, eq, isNull } from 'drizzle-orm';
import type { TransactionType } from '@hub/shared';
import type { Executor } from '../../config/db';
import { expenseCategories, transactions } from '../../db/schema';

export type CategoryRow = typeof expenseCategories.$inferSelect;
type NewCategory = Pick<CategoryRow, 'name' | 'type' | 'icon' | 'color'> & {
  description?: string | null;
};
type CategoryChanges = Partial<Pick<CategoryRow, 'name' | 'icon' | 'color' | 'description'>>;

const active = (userId: string) =>
  and(eq(expenseCategories.userId, userId), isNull(expenseCategories.archivedAt));

export function listActive(db: Executor, userId: string, type?: TransactionType) {
  return db
    .select()
    .from(expenseCategories)
    .where(type ? and(active(userId), eq(expenseCategories.type, type)) : active(userId))
    .orderBy(
      asc(expenseCategories.type),
      asc(expenseCategories.createdAt),
      asc(expenseCategories.name),
    );
}

export async function findActive(db: Executor, userId: string, id: string) {
  const [row] = await db
    .select()
    .from(expenseCategories)
    .where(and(active(userId), eq(expenseCategories.id, id)))
    .limit(1);
  return row;
}

export async function insert(db: Executor, userId: string, values: NewCategory) {
  const [row] = await db
    .insert(expenseCategories)
    .values({ ...values, userId })
    .returning();
  return row!;
}

export async function update(db: Executor, userId: string, id: string, changes: CategoryChanges) {
  const [row] = await db
    .update(expenseCategories)
    .set({ ...changes, updatedAt: new Date() })
    // CU-06: también las archivadas se pueden editar; solo se exige que sean del usuario.
    .where(owned(userId, id))
    .returning();
  return row;
}

export async function countTransactions(
  db: Executor,
  userId: string,
  categoryId: string,
): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(transactions)
    .where(and(eq(transactions.userId, userId), eq(transactions.categoryId, categoryId)));
  return row?.value ?? 0;
}

const owned = (userId: string, id: string) =>
  and(eq(expenseCategories.userId, userId), eq(expenseCategories.id, id));

export async function hardDelete(db: Executor, userId: string, id: string): Promise<void> {
  await db.delete(expenseCategories).where(owned(userId, id));
}

export async function archive(db: Executor, userId: string, id: string): Promise<void> {
  await db
    .update(expenseCategories)
    .set({ archivedAt: new Date(), updatedAt: new Date() })
    .where(owned(userId, id));
}
