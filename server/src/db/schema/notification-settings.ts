import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  primaryKey,
  time,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { oneOfCheck } from './checks';
import { users } from './users';

// Qué avisos recibe cada usuario (CU-18). Sin fila valen los valores por defecto.
export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    enabled: boolean('enabled').notNull().default(true),
    remindersEnabled: boolean('reminders_enabled').notNull().default(true),
    expensesNudgeEnabled: boolean('expenses_nudge_enabled').notNull().default(false),
    expensesNudgeTime: time('expenses_nudge_time').notNull().default('21:00'),
    habitsNudgeEnabled: boolean('habits_nudge_enabled').notNull().default(false),
    habitsNudgeTime: time('habits_nudge_time').notNull().default('20:00'),
    quietStart: time('quiet_start'),
    quietEnd: time('quiet_end'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'notification_preferences_quiet_check',
      sql`(${t.quietStart} IS NULL) = (${t.quietEnd} IS NULL)`,
    ),
  ],
);

// Avisos ya enviados (o intentados): se registran antes de enviar para no repetirlos.
export const notificationDeliveries = pgTable(
  'notification_deliveries',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 32 }).notNull(),
    refKey: varchar('ref_key', { length: 80 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.kind, t.refKey] }),
    index('notification_deliveries_created_at_idx').on(t.createdAt),
    // Los de `DeliveryKind` (notifications/alerts.repository.ts).
    oneOfCheck('notification_deliveries_kind_check', t.kind, [
      'reminder',
      'expenses_nudge',
      'habits_nudge',
    ]),
  ],
);
