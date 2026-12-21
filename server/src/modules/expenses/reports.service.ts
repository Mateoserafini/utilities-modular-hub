import { sql } from 'drizzle-orm';
import {
  monthBounds,
  monthlyReportQuerySchema,
  todayInTimeZone,
  type MonthlyReport,
  type TransactionType,
} from '@hub/shared';
import type { z } from 'zod';
import { getDb } from '../../config/db';
import { UnauthorizedError } from '../../core/errors/app-error';
import { findUser } from '../users/users.repository';
import type { Clock } from './transactions.service';

type Query = z.output<typeof monthlyReportQuerySchema>;

/**
 * Totales del mes en la moneda base del usuario, calculados en Postgres con NUMERIC exacto.
 * Solo suman los movimientos registrados con esa moneda base (base_amount es comparable).
 */
export async function monthlyReport(
  userId: string,
  query: Query,
  now: Clock,
): Promise<MonthlyReport> {
  const db = getDb();
  const user = await findUser(db, userId);
  if (!user) throw new UnauthorizedError();
  const month = query.month ?? todayInTimeZone(user.timezone, now()).slice(0, 7);
  const { from, to } = monthBounds(month);
  const inMonth = sql`t.user_id = ${userId} and t.occurred_at >= ${from} and t.occurred_at < ${to}`;
  const sameBase = sql`t.base_currency = ${user.baseCurrency}`;

  const totals = await db.execute<{
    income: string;
    expense: string;
    balance: string;
    excluded: string;
  }>(sql`
    select
      round(coalesce(sum(t.base_amount) filter (where t.type = 'income' and ${sameBase}), 0::numeric), 2)::text as income,
      round(coalesce(sum(t.base_amount) filter (where t.type = 'expense' and ${sameBase}), 0::numeric), 2)::text as expense,
      round(
        coalesce(sum(t.base_amount) filter (where t.type = 'income' and ${sameBase}), 0::numeric)
        - coalesce(sum(t.base_amount) filter (where t.type = 'expense' and ${sameBase}), 0::numeric),
        2
      )::text as balance,
      count(*) filter (where not ${sameBase})::text as excluded
    from transactions t
    where ${inMonth}
  `);

  const categories = await db.execute<{
    category_id: string;
    name: string;
    icon: string;
    color: string;
    type: TransactionType;
    archived: boolean;
    total: string;
    percentage: string;
  }>(sql`
    select
      c.id as category_id, c.name, c.icon, c.color, t.type,
      c.archived_at is not null as archived,
      round(sum(t.base_amount), 2)::text as total,
      round(sum(t.base_amount) * 100 / nullif(sum(sum(t.base_amount)) over (partition by t.type), 0), 1)::text as percentage
    from transactions t
    join expense_categories c on c.id = t.category_id
    where ${inMonth} and ${sameBase}
    group by c.id, c.name, c.icon, c.color, c.archived_at, t.type
    order by t.type asc, sum(t.base_amount) desc, c.name asc
  `);

  // Movimientos guardados con otra moneda base: se totalizan aparte y sin convertir,
  // porque cada base_amount quedó congelado en la moneda base de su momento.
  const others = await db.execute<{
    currency: string;
    income: string;
    expense: string;
    balance: string;
    count: string;
  }>(sql`
    select
      t.base_currency as currency,
      round(coalesce(sum(t.base_amount) filter (where t.type = 'income'), 0::numeric), 2)::text as income,
      round(coalesce(sum(t.base_amount) filter (where t.type = 'expense'), 0::numeric), 2)::text as expense,
      round(
        coalesce(sum(t.base_amount) filter (where t.type = 'income'), 0::numeric)
        - coalesce(sum(t.base_amount) filter (where t.type = 'expense'), 0::numeric),
        2
      )::text as balance,
      count(*)::text as count
    from transactions t
    where ${inMonth} and not ${sameBase}
    group by t.base_currency
    order by t.base_currency asc
  `);

  const row = totals.rows[0]!;
  return {
    month,
    currency: user.baseCurrency,
    income: row.income,
    expense: row.expense,
    balance: row.balance,
    excludedCount: Number(row.excluded),
    otherCurrencies: others.rows.map((o) => ({
      currency: o.currency,
      income: o.income,
      expense: o.expense,
      balance: o.balance,
      count: Number(o.count),
    })),
    byCategory: categories.rows.map((c) => ({
      categoryId: c.category_id,
      name: c.name,
      icon: c.icon,
      color: c.color,
      type: c.type,
      archived: c.archived,
      total: c.total,
      percentage: c.percentage ?? '0.0',
    })),
  };
}
