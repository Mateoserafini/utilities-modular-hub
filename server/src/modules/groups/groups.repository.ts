import { and, asc, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { GroupCurrency } from '@hub/shared';
import type { Executor } from '../../config/db';
import { expenseGroups, groupMembers, users } from '../../db/schema';

export type GroupRow = typeof expenseGroups.$inferSelect;
export type MemberRow = typeof groupMembers.$inferSelect;

/** Bloquea la fila del grupo hasta el final de la transacción; sin fila, `undefined`. */
export async function lockGroup(db: Executor, groupId: string) {
  const [row] = await db
    .select()
    .from(expenseGroups)
    .where(eq(expenseGroups.id, groupId))
    .for('update');
  return row;
}

export async function findGroup(db: Executor, groupId: string) {
  const [row] = await db.select().from(expenseGroups).where(eq(expenseGroups.id, groupId));
  return row;
}

export async function findGroupByTokenHash(db: Executor, tokenHash: string) {
  const [row] = await db
    .select()
    .from(expenseGroups)
    .where(eq(expenseGroups.inviteTokenHash, tokenHash));
  return row;
}

export async function insertGroup(db: Executor, name: string) {
  const [row] = await db.insert(expenseGroups).values({ name }).returning();
  return row!;
}

export async function updateGroup(
  db: Executor,
  groupId: string,
  values: Partial<Pick<GroupRow, 'name' | 'inviteTokenHash' | 'inviteExpiresAt'>>,
) {
  const [row] = await db
    .update(expenseGroups)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(expenseGroups.id, groupId))
    .returning();
  return row!;
}

export async function deleteGroup(db: Executor, groupId: string): Promise<void> {
  await db.delete(expenseGroups).where(eq(expenseGroups.id, groupId));
}

/** Membresía del usuario en el grupo, también si ya salió. */
export async function findMembership(db: Executor, groupId: string, userId: string) {
  const [row] = await db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)));
  return row;
}

export async function findMember(db: Executor, groupId: string, memberId: string) {
  const [row] = await db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.id, memberId)));
  return row;
}

/** Todos los miembros (también los que salieron) con nombre y foto, nunca el email. */
export function listMembers(db: Executor, groupId: string) {
  return db
    .select({
      id: groupMembers.id,
      name: users.name,
      avatarUrl: users.avatarUrl,
      role: groupMembers.role,
      leftAt: groupMembers.leftAt,
    })
    .from(groupMembers)
    .innerJoin(users, eq(users.id, groupMembers.userId))
    .where(eq(groupMembers.groupId, groupId))
    .orderBy(asc(groupMembers.createdAt), asc(groupMembers.id));
}

export async function countActiveMembers(
  db: Executor,
  groupIds: string[],
): Promise<Map<string, number>> {
  if (groupIds.length === 0) return new Map();
  const rows = await db
    .select({ groupId: groupMembers.groupId, n: count() })
    .from(groupMembers)
    .where(and(inArray(groupMembers.groupId, groupIds), isNull(groupMembers.leftAt)))
    .groupBy(groupMembers.groupId);
  return new Map(rows.map((row) => [row.groupId, row.n]));
}

/** Grupos donde el usuario es miembro activo, con su membresía. */
export function listActiveMemberships(db: Executor, userId: string) {
  return db
    .select({ group: expenseGroups, member: groupMembers })
    .from(groupMembers)
    .innerJoin(expenseGroups, eq(expenseGroups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.userId, userId), isNull(groupMembers.leftAt)))
    .orderBy(asc(expenseGroups.createdAt), asc(expenseGroups.id));
}

export async function insertMember(
  db: Executor,
  values: { groupId: string; userId: string; role: 'admin' | 'member' },
) {
  const [row] = await db.insert(groupMembers).values(values).returning();
  return row!;
}

export async function setLeftAt(
  db: Executor,
  memberId: string,
  leftAt: Date | null,
): Promise<void> {
  await db.update(groupMembers).set({ leftAt }).where(eq(groupMembers.id, memberId));
}

export interface BalanceRow extends Record<string, unknown> {
  group_id: string;
  member_id: string;
  left: boolean;
  currency: GroupCurrency;
  net: string;
  /** El miembro tiene algún gasto, parte o pago en esa moneda. */
  has_entries: boolean;
}

/**
 * Saldo neto de cada miembro por moneda, sumado en `NUMERIC`: lo que pagó − sus partes + pagos que
 * hizo − pagos que recibió. Sale ordenado por id de miembro y sin pasar por float.
 * Con `onlyUserId`, solo las membresías de ese usuario.
 */
export async function netBalances(
  db: Executor,
  groupIds: string[],
  onlyUserId?: string,
): Promise<BalanceRow[]> {
  if (groupIds.length === 0) return [];
  const ids = sql.join(
    groupIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const result = await db.execute<BalanceRow>(sql`
    select m.group_id, m.id as member_id, (m.left_at is not null) as "left", c.currency,
           round(coalesce(sum(d.delta), 0), 2)::text as net,
           count(d.delta) > 0 as has_entries
    from group_members m
    cross join (values ('ARS'), ('USD')) as c(currency)
    left join (
      select paid_by_member_id as member_id, currency, amount as delta
        from group_expenses where group_id in (${ids})
      union all
      select s.member_id, e.currency, -s.amount
        from group_expenses e join group_expense_shares s on s.expense_id = e.id
        where e.group_id in (${ids})
      union all
      select from_member_id, currency, amount from group_payments where group_id in (${ids})
      union all
      select to_member_id, currency, -amount from group_payments where group_id in (${ids})
    ) as d on d.member_id = m.id and d.currency = c.currency
    where m.group_id in (${ids}) ${onlyUserId ? sql`and m.user_id = ${onlyUserId}` : sql``}
    group by m.group_id, m.id, c.currency
    order by m.id
  `);
  return result.rows;
}
