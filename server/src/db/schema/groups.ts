import { sql } from 'drizzle-orm';
import {
  char,
  check,
  date,
  foreignKey,
  index,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './users';

// Grupos (CU-22): las filas son de un grupo, no de un usuario; el acceso se decide por la membresía.
// Las FK hacia `group_members` son compuestas (mismo grupo) y `NO ACTION`: se comprueban al final
// de la sentencia, así borrar un grupo se lleva todo en cascada.

const id = () =>
  uuid('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`);
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();
const amount = () => numeric('amount', { precision: 14, scale: 2 }).notNull();

export const expenseGroups = pgTable('expense_groups', {
  id: id(),
  name: varchar('name', { length: 60 }).notNull(),
  // Solo el hash SHA-256 del token de invitación.
  inviteTokenHash: text('invite_token_hash').unique(),
  inviteExpiresAt: timestamp('invite_expires_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

const groupId = () =>
  uuid('group_id')
    .notNull()
    .references(() => expenseGroups.id, { onDelete: 'cascade' });

export const groupMembers = pgTable(
  'group_members',
  {
    id: id(),
    groupId: groupId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    role: varchar('role', { length: 16 }).notNull(),
    // Con valor, salió del grupo; volver a unirse reactiva la misma fila.
    leftAt: timestamp('left_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique('group_members_group_user_unique').on(t.groupId, t.userId),
    unique('group_members_group_id_unique').on(t.groupId, t.id),
    uniqueIndex('group_members_one_admin_unique')
      .on(t.groupId)
      .where(sql`${t.role} = 'admin'`),
    index('group_members_user_id_idx').on(t.userId),
    check('group_members_role_check', sql`${t.role} IN ('admin', 'member')`),
  ],
);

export const groupExpenses = pgTable(
  'group_expenses',
  {
    id: id(),
    groupId: groupId(),
    description: varchar('description', { length: 160 }).notNull(),
    amount: amount(),
    currency: char('currency', { length: 3 }).notNull(),
    occurredAt: date('occurred_at').notNull(),
    paidByMemberId: uuid('paid_by_member_id').notNull(),
    createdByMemberId: uuid('created_by_member_id').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('group_expenses_group_id_unique').on(t.groupId, t.id),
    index('group_expenses_group_date_idx').on(t.groupId, t.occurredAt.desc()),
    foreignKey({
      name: 'group_expenses_payer_fk',
      columns: [t.groupId, t.paidByMemberId],
      foreignColumns: [groupMembers.groupId, groupMembers.id],
    }),
    foreignKey({
      name: 'group_expenses_creator_fk',
      columns: [t.groupId, t.createdByMemberId],
      foreignColumns: [groupMembers.groupId, groupMembers.id],
    }),
    check('group_expenses_amount_check', sql`${t.amount} > 0`),
    check('group_expenses_currency_check', sql`${t.currency} IN ('ARS', 'USD')`),
  ],
);

export const groupExpenseShares = pgTable(
  'group_expense_shares',
  {
    groupId: uuid('group_id').notNull(),
    expenseId: uuid('expense_id').notNull(),
    memberId: uuid('member_id').notNull(),
    amount: amount(),
  },
  (t) => [
    primaryKey({ columns: [t.expenseId, t.memberId] }),
    foreignKey({
      name: 'group_expense_shares_expense_fk',
      columns: [t.groupId, t.expenseId],
      foreignColumns: [groupExpenses.groupId, groupExpenses.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'group_expense_shares_member_fk',
      columns: [t.groupId, t.memberId],
      foreignColumns: [groupMembers.groupId, groupMembers.id],
    }),
    // Repartir 0,01 entre 3 deja partes en 0.
    check('group_expense_shares_amount_check', sql`${t.amount} >= 0`),
  ],
);

export const groupPayments = pgTable(
  'group_payments',
  {
    id: id(),
    groupId: groupId(),
    fromMemberId: uuid('from_member_id').notNull(),
    toMemberId: uuid('to_member_id').notNull(),
    amount: amount(),
    currency: char('currency', { length: 3 }).notNull(),
    occurredAt: date('occurred_at').notNull(),
    createdByMemberId: uuid('created_by_member_id').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('group_payments_group_id_idx').on(t.groupId),
    foreignKey({
      name: 'group_payments_from_fk',
      columns: [t.groupId, t.fromMemberId],
      foreignColumns: [groupMembers.groupId, groupMembers.id],
    }),
    foreignKey({
      name: 'group_payments_to_fk',
      columns: [t.groupId, t.toMemberId],
      foreignColumns: [groupMembers.groupId, groupMembers.id],
    }),
    foreignKey({
      name: 'group_payments_creator_fk',
      columns: [t.groupId, t.createdByMemberId],
      foreignColumns: [groupMembers.groupId, groupMembers.id],
    }),
    check('group_payments_amount_check', sql`${t.amount} > 0`),
    check('group_payments_currency_check', sql`${t.currency} IN ('ARS', 'USD')`),
    check('group_payments_distinct_check', sql`${t.fromMemberId} <> ${t.toMemberId}`),
  ],
);
