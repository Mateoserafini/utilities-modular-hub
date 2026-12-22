import { sql } from 'drizzle-orm';
import {
  char,
  check,
  date,
  index,
  pgTable,
  primaryKey,
  smallint,
  time,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { users } from './users';

export const reminderCategories = pgTable(
  'reminder_categories',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 40 }).notNull(),
    color: char('color', { length: 7 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('reminder_categories_user_name_unique').on(t.userId, sql`lower(${t.name})`)],
);

export const reminders = pgTable(
  'reminders',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: varchar('title', { length: 120 }).notNull(),
    notes: varchar('notes', { length: 1000 }),
    date: date('date'),
    time: time('time'),
    recurrence: varchar('recurrence', { length: 16 }).notNull().default('none'),
    weekdays: smallint('weekdays').array(),
    // Minutos de anticipación del aviso (0 = a su hora); null = sin aviso.
    notifyBeforeMinutes: smallint('notify_before_minutes').default(0),
    categoryId: uuid('category_id').references(() => reminderCategories.id, {
      onDelete: 'set null',
    }),
    doneAt: timestamp('done_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('reminders_user_id_idx').on(t.userId),
    index('reminders_category_id_idx').on(t.categoryId),
    check(
      'reminders_recurrence_check',
      sql`${t.recurrence} IN ('none', 'daily', 'weekly', 'monthly')`,
    ),
    check(
      'reminders_recurring_needs_date_check',
      sql`${t.recurrence} = 'none' OR ${t.date} IS NOT NULL`,
    ),
    check(
      'reminders_weekdays_check',
      sql`(${t.recurrence} = 'weekly' AND ${t.weekdays} IS NOT NULL AND cardinality(${t.weekdays}) > 0) OR (${t.recurrence} <> 'weekly' AND ${t.weekdays} IS NULL)`,
    ),
    check('reminders_time_needs_date_check', sql`${t.time} IS NULL OR ${t.date} IS NOT NULL`),
    check('reminders_notify_before_check', sql`${t.notifyBeforeMinutes} BETWEEN 0 AND 1440`),
  ],
);

export const reminderCompletions = pgTable(
  'reminder_completions',
  {
    reminderId: uuid('reminder_id')
      .notNull()
      .references(() => reminders.id, { onDelete: 'cascade' }),
    occurrenceDate: date('occurrence_date').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.reminderId, t.occurrenceDate] })],
);
