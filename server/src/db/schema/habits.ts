import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  date,
  index,
  pgTable,
  smallint,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { FREQUENCY_TYPES } from '@hub/shared';
import { oneOfCheck } from './checks';
import { users } from './users';

export const habits = pgTable(
  'habits',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 80 }).notNull(),
    groupName: varchar('group_name', { length: 40 }),
    icon: varchar('icon', { length: 40 }).notNull().default('check-circle'),
    color: char('color', { length: 7 }).notNull().default('#0f766e'),
    frequencyType: varchar('frequency_type', { length: 16 }).notNull().default('daily'),
    targetDays: smallint('target_days').array(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('habits_user_id_idx').on(t.userId),
    oneOfCheck('habits_frequency_type_check', t.frequencyType, FREQUENCY_TYPES),
  ],
);

export const habitLogs = pgTable(
  'habit_logs',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    habitId: uuid('habit_id')
      .notNull()
      .references(() => habits.id, { onDelete: 'cascade' }),
    logDate: date('log_date').notNull(),
    completed: boolean('completed').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('habit_logs_habit_id_log_date_unique').on(t.habitId, t.logDate),
    index('habit_logs_user_id_idx').on(t.userId),
  ],
);
