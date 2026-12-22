import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  date,
  index,
  jsonb,
  numeric,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { type CardRateDetails, SUPPORTED_CURRENCIES, TRANSACTION_TYPES } from '@hub/shared';
import { oneOfCheck } from './checks';
import { users } from './users';

export const expenseCategories = pgTable(
  'expense_categories',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 60 }).notNull(),
    description: varchar('description', { length: 160 }),
    type: varchar('type', { length: 16 }).notNull(),
    icon: varchar('icon', { length: 40 }).notNull(),
    color: char('color', { length: 7 }).notNull(),
    isDefaultSeed: boolean('is_default_seed').notNull().default(false),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('expense_categories_user_id_idx').on(t.userId),
    uniqueIndex('expense_categories_active_name_unique')
      .on(t.userId, t.type, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} is null`),
    oneOfCheck('expense_categories_type_check', t.type, TRANSACTION_TYPES),
  ],
);

export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => expenseCategories.id, { onDelete: 'restrict' }),
    type: varchar('type', { length: 16 }).notNull(),
    description: varchar('description', { length: 160 }),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    baseCurrency: char('base_currency', { length: 3 }).notNull(),
    exchangeRate: numeric('exchange_rate', { precision: 14, scale: 4 }).notNull().default('1.0000'),
    exchangeRateSource: varchar('exchange_rate_source', { length: 60 }),
    exchangeRateDetails: jsonb('exchange_rate_details').$type<CardRateDetails>(),
    baseAmount: numeric('base_amount', { precision: 14, scale: 2 }).notNull(),
    isRecurring: boolean('is_recurring').notNull().default(false),
    occurredAt: date('occurred_at').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('transactions_user_id_occurred_at_idx').on(t.userId, t.occurredAt.desc()),
    index('transactions_category_id_idx').on(t.categoryId),
    check('transactions_amount_positive', sql`${t.amount} > 0`),
    oneOfCheck('transactions_type_check', t.type, TRANSACTION_TYPES),
    oneOfCheck('transactions_currency_check', t.currency, SUPPORTED_CURRENCIES),
    oneOfCheck('transactions_base_currency_check', t.baseCurrency, SUPPORTED_CURRENCIES),
  ],
);
