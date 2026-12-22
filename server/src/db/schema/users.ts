import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { CARD_PAYMENT_MODES, SUPPORTED_CURRENCIES, THEMES } from '@hub/shared';
import { oneOfCheck } from './checks';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

export const users = pgTable(
  'users',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    email: varchar('email', { length: 255 }).notNull().unique(),
    passwordHash: text('password_hash'),
    googleId: varchar('google_id', { length: 255 }).unique(),
    name: varchar('name', { length: 120 }).notNull(),
    avatarUrl: text('avatar_url'),
    baseCurrency: char('base_currency', { length: 3 }).notNull().default('ARS'),
    timezone: varchar('timezone', { length: 64 })
      .notNull()
      .default('America/Argentina/Buenos_Aires'),
    theme: varchar('theme', { length: 16 }).notNull().default('light'),
    emailVerified: boolean('email_verified').notNull().default(false),
    cardPaymentMode: varchar('card_payment_mode', { length: 16 }).notNull().default('pesos'),
    iibbRate: numeric('iibb_rate', { precision: 5, scale: 2 }).notNull().default('2.00'),
    // Solo las cuentas demo (CU-19): cuándo vencen y el tick las borra. Nulo = cuenta real.
    demoExpiresAt: timestamp('demo_expires_at', { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    index('users_demo_expires_at_idx')
      .on(t.demoExpiresAt)
      .where(sql`${t.demoExpiresAt} is not null`),
    oneOfCheck('users_base_currency_check', t.baseCurrency, SUPPORTED_CURRENCIES),
    oneOfCheck('users_theme_check', t.theme, THEMES),
    oneOfCheck('users_card_payment_mode_check', t.cardPaymentMode, CARD_PAYMENT_MODES),
  ],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('refresh_tokens_user_id_idx').on(t.userId)],
);

export const userModules = pgTable(
  'user_modules',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    moduleKey: varchar('module_key', { length: 40 }).notNull(),
    enabled: boolean('enabled').notNull().default(true),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('user_modules_user_id_module_key_unique').on(t.userId, t.moduleKey),
    index('user_modules_user_id_idx').on(t.userId),
  ],
);
