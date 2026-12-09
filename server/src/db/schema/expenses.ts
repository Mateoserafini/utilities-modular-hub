import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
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
  ],
);
