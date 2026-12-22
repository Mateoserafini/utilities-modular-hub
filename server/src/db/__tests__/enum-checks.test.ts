import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { PoolClient } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CARD_PAYMENT_MODES,
  exchangeRateQuerySchema,
  FREQUENCY_TYPES,
  RATE_TYPES,
  SUPPORTED_CURRENCIES,
  THEMES,
  TRANSACTION_TYPES,
} from '@hub/shared';
import { closeDb, getDb } from '../../config/db';
import type { DeliveryKind } from '../../modules/notifications/alerts.repository';
import { resetDb } from '../../test/db';

beforeEach(resetDb);
afterAll(closeDb);

// Un aviso nuevo rompe el typecheck acá: también necesita migrar el CHECK.
const DELIVERY_KINDS: Record<DeliveryKind, true> = {
  reminder: true,
  expenses_nudge: true,
  habits_nudge: true,
};

// `tarjeta` fue el tipo de cotización anterior a `oficial`: puede haber quedado en el cache.
const STORED_RATE_TYPES = [...RATE_TYPES, 'tarjeta'];

type Table =
  | 'users'
  | 'expense_categories'
  | 'transactions'
  | 'habits'
  | 'notification_deliveries'
  | 'exchange_rates_cache';

const COLUMNS: [Table, string, readonly string[]][] = [
  ['users', 'base_currency', SUPPORTED_CURRENCIES],
  ['users', 'theme', THEMES],
  ['users', 'card_payment_mode', CARD_PAYMENT_MODES],
  ['expense_categories', 'type', TRANSACTION_TYPES],
  ['transactions', 'type', TRANSACTION_TYPES],
  ['transactions', 'currency', SUPPORTED_CURRENCIES],
  ['transactions', 'base_currency', SUPPORTED_CURRENCIES],
  ['habits', 'frequency_type', FREQUENCY_TYPES],
  ['notification_deliveries', 'kind', Object.keys(DELIVERY_KINDS)],
  ['exchange_rates_cache', 'from_currency', [exchangeRateQuerySchema.shape.from.value]],
  ['exchange_rates_cache', 'to_currency', [exchangeRateQuerySchema.shape.to.value]],
  ['exchange_rates_cache', 'rate_type', STORED_RATE_TYPES],
];

const constraintName = (table: string, column: string) => `${table}_${column}_check`;
const CONSTRAINTS = COLUMNS.map(([table, column]) => constraintName(table, column)).sort();

class Fixture {
  private constructor(
    readonly client: PoolClient,
    private readonly userId: string,
    private readonly categoryId: string,
  ) {}

  /** Todo lo que hace `run` se revierte, incluido el DDL. */
  static async inRolledBackTransaction(run: (fixture: Fixture) => Promise<void>): Promise<void> {
    const client = await getDb().$client.connect();
    try {
      await client.query('BEGIN');
      const userId = randomUUID();
      const categoryId = randomUUID();
      await client.query('INSERT INTO users (id, email, name) VALUES ($1, $2, $3)', [
        userId,
        `${userId}@example.com`,
        'Ana',
      ]);
      await client.query(
        `INSERT INTO expense_categories (id, user_id, name, type, icon, color)
         VALUES ($1, $2, 'Base', 'expense', 'tag', '#000000')`,
        [categoryId, userId],
      );
      await run(new Fixture(client, userId, categoryId));
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  }

  async insert(table: Table, overrides: Record<string, string> = {}): Promise<void> {
    const unique = randomUUID();
    const rows: Record<Table, Record<string, string>> = {
      users: { email: `${unique}@example.com`, name: 'Beto' },
      expense_categories: {
        user_id: this.userId,
        name: unique,
        type: 'expense',
        icon: 'tag',
        color: '#000000',
      },
      transactions: {
        user_id: this.userId,
        category_id: this.categoryId,
        type: 'expense',
        amount: '1.00',
        currency: 'ARS',
        base_currency: 'ARS',
        base_amount: '1.00',
        occurred_at: '2026-01-01',
      },
      habits: { user_id: this.userId, name: 'Leer' },
      notification_deliveries: { user_id: this.userId, kind: 'reminder', ref_key: unique },
      exchange_rates_cache: {
        from_currency: 'USD',
        to_currency: 'ARS',
        rate_type: 'oficial',
        rate: '1500.0000',
        source: 'dolarapi',
        fetched_at: '2026-01-01T00:00:00Z',
        expires_at: '2026-01-01T01:00:00Z',
      },
    };
    const row = { ...rows[table], ...overrides };
    const columns = Object.keys(row);
    await this.client.query(
      `INSERT INTO ${table} (${columns.join(', ')})
       VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')})`,
      Object.values(row),
    );
  }
}

describe('CHECK de las columnas tipo enum', () => {
  it.each(COLUMNS)('%s.%s rechaza un valor fuera de la lista', async (table, column) => {
    await Fixture.inRolledBackTransaction(async (fixture) => {
      await expect(fixture.insert(table, { [column]: 'xyz' })).rejects.toMatchObject({
        code: '23514',
        constraint: constraintName(table, column),
      });
    });
  });

  it.each(COLUMNS)('%s.%s acepta todos sus valores', async (table, column, values) => {
    await Fixture.inRolledBackTransaction(async (fixture) => {
      for (const value of values) {
        await fixture.client.query('SAVEPOINT valid');
        await fixture.insert(table, { [column]: value });
        await fixture.client.query('ROLLBACK TO SAVEPOINT valid');
      }
    });
  });
});

describe('migración 0014 sobre una base en 0013', () => {
  const statements = () =>
    readFileSync(
      fileURLToPath(new URL('../migrations/0014_enum_checks.sql', import.meta.url)),
      'utf8',
    )
      .split('--> statement-breakpoint')
      .map((s) => s.trim());

  // 0014 solo agrega constraints: sin ellos el esquema es el de 0013.
  async function revertTo0013(client: PoolClient) {
    for (const [table, column] of COLUMNS) {
      await client.query(`ALTER TABLE ${table} DROP CONSTRAINT ${constraintName(table, column)}`);
    }
  }

  async function apply(client: PoolClient) {
    for (const statement of statements()) await client.query(statement);
  }

  async function snapshot(client: PoolClient) {
    const tables = [...new Set(COLUMNS.map(([table]) => table))];
    const result: unknown[] = [];
    for (const table of tables) {
      result.push((await client.query(`SELECT * FROM ${table} ORDER BY 1, 2, 3`)).rows);
    }
    return result;
  }

  it('solo agrega los CHECK esperados', () => {
    const names = statements().map(
      (s) => /^ALTER TABLE "\w+" ADD CONSTRAINT "(\w+)" CHECK \([^;]*\);$/.exec(s)?.[1],
    );
    expect(names.sort()).toEqual(CONSTRAINTS);
  });

  it('se aplica sobre filas representativas sin modificarlas', async () => {
    await Fixture.inRolledBackTransaction(async (fixture) => {
      const { client } = fixture;
      await revertTo0013(client);
      for (const [table, column, values] of COLUMNS) {
        for (const value of values) {
          // El cache es único por par y tipo: una fila por tipo cubre también el par.
          if (table === 'exchange_rates_cache' && column !== 'rate_type') continue;
          await fixture.insert(table, { [column]: value });
        }
      }
      const before = await snapshot(client);

      await apply(client);

      const { rows } = await client.query(
        `SELECT conname FROM pg_constraint
         WHERE conname = ANY($1) AND contype = 'c' AND convalidated ORDER BY conname`,
        [CONSTRAINTS],
      );
      expect(rows.map((r) => r.conname as string).sort()).toEqual(CONSTRAINTS);
      expect(await snapshot(client)).toEqual(before);
    });
  });

  it('falla si hay una fila que viola un CHECK', async () => {
    await Fixture.inRolledBackTransaction(async (fixture) => {
      await revertTo0013(fixture.client);
      await fixture.insert('users', { theme: 'system' });
      await expect(apply(fixture.client)).rejects.toMatchObject({
        code: '23514',
        constraint: 'users_theme_check',
      });
    });
  });
});
