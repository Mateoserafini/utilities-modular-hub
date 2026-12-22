import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { GroupCurrency, GroupShare } from '@hub/shared';
import type { Executor } from '../../config/db';
import { groupExpenses, groupExpenseShares, groupPayments } from '../../db/schema';

export type ExpenseRow = typeof groupExpenses.$inferSelect;
export type PaymentRow = typeof groupPayments.$inferSelect;
export type ExpenseValues = Pick<
  ExpenseRow,
  'description' | 'amount' | 'currency' | 'occurredAt' | 'paidByMemberId'
>;
export type PaymentValues = Pick<
  PaymentRow,
  'amount' | 'currency' | 'occurredAt' | 'fromMemberId' | 'toMemberId'
>;

// Todas las consultas filtran por grupo: un id de otro grupo no existe.
const expenseIn = (groupId: string, id: string) =>
  and(eq(groupExpenses.groupId, groupId), eq(groupExpenses.id, id));
const paymentIn = (groupId: string, id: string) =>
  and(eq(groupPayments.groupId, groupId), eq(groupPayments.id, id));

export async function findExpense(db: Executor, groupId: string, id: string) {
  const [row] = await db.select().from(groupExpenses).where(expenseIn(groupId, id));
  return row;
}

export async function insertExpense(
  db: Executor,
  values: ExpenseValues & { groupId: string; createdByMemberId: string },
) {
  const [row] = await db.insert(groupExpenses).values(values).returning();
  return row!;
}

export async function updateExpense(
  db: Executor,
  groupId: string,
  id: string,
  values: ExpenseValues,
) {
  const [row] = await db
    .update(groupExpenses)
    .set({ ...values, updatedAt: new Date() })
    .where(expenseIn(groupId, id))
    .returning();
  return row!;
}

export async function deleteExpense(db: Executor, groupId: string, id: string): Promise<void> {
  await db.delete(groupExpenses).where(expenseIn(groupId, id));
}

export async function replaceShares(
  db: Executor,
  groupId: string,
  expenseId: string,
  shares: GroupShare[],
): Promise<void> {
  await db.delete(groupExpenseShares).where(eq(groupExpenseShares.expenseId, expenseId));
  await db
    .insert(groupExpenseShares)
    .values(shares.map((share) => ({ ...share, groupId, expenseId })));
}

/** Partes de esos gastos, por gasto y ordenadas por miembro (una sola consulta). */
export async function sharesByExpense(
  db: Executor,
  expenseIds: string[],
): Promise<Map<string, GroupShare[]>> {
  const byExpense = new Map<string, GroupShare[]>(expenseIds.map((id) => [id, []]));
  if (expenseIds.length === 0) return byExpense;
  const rows = await db
    .select()
    .from(groupExpenseShares)
    .where(inArray(groupExpenseShares.expenseId, expenseIds))
    .orderBy(asc(groupExpenseShares.memberId));
  for (const row of rows) {
    byExpense.get(row.expenseId)!.push({ memberId: row.memberId, amount: row.amount });
  }
  return byExpense;
}

export async function findPayment(db: Executor, groupId: string, id: string) {
  const [row] = await db.select().from(groupPayments).where(paymentIn(groupId, id));
  return row;
}

export async function insertPayment(
  db: Executor,
  values: PaymentValues & { groupId: string; createdByMemberId: string },
) {
  const [row] = await db.insert(groupPayments).values(values).returning();
  return row!;
}

export async function updatePayment(
  db: Executor,
  groupId: string,
  id: string,
  values: PaymentValues,
) {
  const [row] = await db
    .update(groupPayments)
    .set({ ...values, updatedAt: new Date() })
    .where(paymentIn(groupId, id))
    .returning();
  return row!;
}

export async function deletePayment(db: Executor, groupId: string, id: string): Promise<void> {
  await db.delete(groupPayments).where(paymentIn(groupId, id));
}

/** Posición de un movimiento en la lista: fecha, alta (con microsegundos) e id. */
export interface EntryPosition {
  date: string;
  createdAt: string;
  id: string;
}

export interface EntryRow extends Record<string, unknown> {
  kind: 'expense' | 'payment';
  id: string;
  amount: string;
  currency: GroupCurrency;
  date: string;
  created_at: string;
  created_by_member_id: string;
  description: string | null;
  paid_by_member_id: string | null;
  from_member_id: string | null;
  to_member_id: string | null;
}

/** Gastos y pagos juntos, los más nuevos primero, desde `after` (sin incluirlo). */
export async function listEntries(
  db: Executor,
  groupId: string,
  limit: number,
  after?: EntryPosition,
): Promise<EntryRow[]> {
  const where = after
    ? sql`group_id = ${groupId} and (occurred_at, created_at, id)
        < (${after.date}::date, ${after.createdAt}::timestamptz, ${after.id}::uuid)`
    : sql`group_id = ${groupId}`;
  const newest = sql`order by occurred_at desc, created_at desc, id desc limit ${limit}`;
  const result = await db.execute<EntryRow>(sql`
    select kind, id, amount::text, currency, occurred_at::text as date,
           to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at,
           created_by_member_id, description, paid_by_member_id, from_member_id, to_member_id
    from (
      (select 'expense' as kind, id, amount, currency, occurred_at, created_at,
              created_by_member_id, description, paid_by_member_id,
              null::uuid as from_member_id, null::uuid as to_member_id
         from group_expenses where ${where} ${newest})
      union all
      (select 'payment', id, amount, currency, occurred_at, created_at,
              created_by_member_id, null, null, from_member_id, to_member_id
         from group_payments where ${where} ${newest})
    ) as entry
    order by entry.occurred_at desc, entry.created_at desc, entry.id desc
    limit ${limit}
  `);
  return result.rows;
}
