import { and, desc, eq, gte, lt, sql, type SQL } from 'drizzle-orm';
import type { CardRateDetails, TransactionType } from '@hub/shared';
import type { Executor } from '../../config/db';
import { expenseCategories, transactions } from '../../db/schema';

const selection = {
  tx: transactions,
  category: {
    id: expenseCategories.id,
    name: expenseCategories.name,
    icon: expenseCategories.icon,
    color: expenseCategories.color,
    archivedAt: expenseCategories.archivedAt,
  },
};

function query(db: Executor, where: SQL | undefined) {
  return db
    .select(selection)
    .from(transactions)
    .innerJoin(expenseCategories, eq(expenseCategories.id, transactions.categoryId))
    .where(where);
}

export async function findOne(db: Executor, userId: string, id: string) {
  const [row] = await query(
    db,
    and(eq(transactions.userId, userId), eq(transactions.id, id)),
  ).limit(1);
  return row;
}

export function list(
  db: Executor,
  userId: string,
  filters: { from: string; to: string; type?: TransactionType; categoryId?: string },
) {
  const conditions = [
    eq(transactions.userId, userId),
    gte(transactions.occurredAt, filters.from),
    lt(transactions.occurredAt, filters.to),
  ];
  if (filters.type) conditions.push(eq(transactions.type, filters.type));
  if (filters.categoryId) conditions.push(eq(transactions.categoryId, filters.categoryId));
  return query(db, and(...conditions)).orderBy(
    desc(transactions.occurredAt),
    desc(transactions.createdAt),
  );
}

/** base_amount = ROUND(amount * exchange_rate, 2), calculado en Postgres con NUMERIC exacto. */
const baseAmountSql = (amount: string, rate: string) =>
  sql`round(${amount}::numeric * ${rate}::numeric, 2)`;

export interface TransactionValues {
  type: TransactionType;
  categoryId: string;
  description: string | null;
  amount: string;
  currency: string;
  baseCurrency: string;
  exchangeRate: string;
  exchangeRateSource: string | null;
  exchangeRateDetails: CardRateDetails | null;
  isRecurring: boolean;
  occurredAt: string;
}

export async function insert(
  db: Executor,
  userId: string,
  values: TransactionValues,
): Promise<string> {
  const [row] = await db
    .insert(transactions)
    .values({ ...values, userId, baseAmount: baseAmountSql(values.amount, values.exchangeRate) })
    .returning({ id: transactions.id });
  return row!.id;
}

export async function update(
  db: Executor,
  userId: string,
  id: string,
  values: TransactionValues,
): Promise<void> {
  await db
    .update(transactions)
    .set({
      ...values,
      baseAmount: baseAmountSql(values.amount, values.exchangeRate),
      updatedAt: new Date(),
    })
    .where(and(eq(transactions.userId, userId), eq(transactions.id, id)));
}

export async function remove(db: Executor, userId: string, id: string): Promise<boolean> {
  const rows = await db
    .delete(transactions)
    .where(and(eq(transactions.userId, userId), eq(transactions.id, id)))
    .returning({ id: transactions.id });
  return rows.length > 0;
}
