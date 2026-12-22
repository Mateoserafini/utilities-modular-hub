import {
  autoRatePair,
  cardRate,
  type CardPaymentMode,
  type CardRateDetails,
  createTransactionInputSchema,
  monthBounds,
  todayInTimeZone,
  transactionListQuerySchema,
  updateTransactionInputSchema,
  type Transaction,
  type TransactionType,
} from '@hub/shared';
import type { z } from 'zod';
import { getDb, isForeignKeyViolation, type Executor } from '../../config/db';
import { NotFoundError, UnauthorizedError, ValidationError } from '../../core/errors/app-error';
import type { RateFetcher } from '../exchange-rates/dolar-api';
import { getRate } from '../exchange-rates/exchange-rates.service';
import { findUser } from '../users/users.repository';
import * as categories from './categories.repository';
import * as repo from './transactions.repository';

type CreateInput = z.output<typeof createTransactionInputSchema>;
type UpdateInput = z.output<typeof updateTransactionInputSchema>;
type ListQuery = z.output<typeof transactionListQuerySchema>;
export type Clock = () => Date;

const NOT_FOUND = 'Movimiento no encontrado.';
const NO_CATEGORY = 'Categoría no encontrada.';

function toTransaction(row: NonNullable<Awaited<ReturnType<typeof repo.findOne>>>): Transaction {
  const { tx, category } = row;
  return {
    id: tx.id,
    type: tx.type as TransactionType,
    category: {
      id: category.id,
      name: category.name,
      icon: category.icon as Transaction['category']['icon'],
      color: category.color,
      archived: category.archivedAt !== null,
    },
    description: tx.description,
    amount: tx.amount,
    currency: tx.currency,
    baseCurrency: tx.baseCurrency,
    exchangeRate: tx.exchangeRate,
    exchangeRateSource: tx.exchangeRateSource,
    exchangeRateDetails: tx.exchangeRateDetails ?? null,
    baseAmount: tx.baseAmount,
    isRecurring: tx.isRecurring,
    occurredAt: tx.occurredAt,
  };
}

async function requireUser(db: Executor, userId: string) {
  const user = await findUser(db, userId);
  if (!user) throw new UnauthorizedError();
  return user;
}

async function requireCategory(
  db: Executor,
  userId: string,
  categoryId: string,
  type: TransactionType,
): Promise<void> {
  const category = await categories.findActive(db, userId, categoryId);
  if (!category) throw new NotFoundError(NO_CATEGORY);
  if (category.type !== type) {
    throw new ValidationError(
      [],
      `La categoría no corresponde a un ${type === 'expense' ? 'gasto' : 'ingreso'}.`,
    );
  }
}

/** La categoría pudo eliminarse entre el control y el guardado: mismo 404 que una inexistente. */
async function guardCategory<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (err) {
    if (isForeignKeyViolation(err, 'transactions_category_id_expense_categories_id_fk')) {
      throw new NotFoundError(NO_CATEGORY);
    }
    throw err;
  }
}

/** Máximo de base_amount (NUMERIC(14,2)) en centésimos: 999999999999.99. */
const MAX_BASE_AMOUNT_CENTS = 10n ** 14n - 1n;

/** Convierte un decimal en texto ("10.00", "2037.7410") a entero escalado, sin pasar por float. */
function scaled(value: string, decimals: number): bigint {
  const [integer = '0', fraction = ''] = value.split('.');
  return BigInt(integer + fraction.padEnd(decimals, '0').slice(0, decimals));
}

/** Rechaza si round(amount × rate, 2) no entra en NUMERIC(14,2); aritmética exacta con BigInt. */
function assertBaseAmountFits(amount: string, rate: string): void {
  const product = scaled(amount, 2) * scaled(rate, 4); // 6 decimales
  const cents = (product + 5000n) / 10000n; // redondeo half-up a 2 decimales
  if (cents > MAX_BASE_AMOUNT_CENTS) {
    throw new ValidationError([], 'El monto convertido a la moneda base es demasiado grande.');
  }
}

interface Snapshot {
  exchangeRate: string;
  exchangeRateSource: string;
  exchangeRateDetails: CardRateDetails | null;
}

interface SnapshotUser {
  iibbRate: string;
  cardPaymentMode: string;
}

/**
 * Tasa que se congela en el movimiento: 1 en moneda base; la manual si la hay; o la oficial
 * con impuestos de tarjeta (solo USD con base ARS).
 */
async function resolveSnapshot(
  currency: string,
  baseCurrency: string,
  options: { manualRate?: string; paymentMode?: CardPaymentMode; user: SnapshotUser },
  now: Clock,
  fetcher: RateFetcher,
): Promise<Snapshot> {
  if (currency === baseCurrency) {
    return {
      exchangeRate: '1.0000',
      exchangeRateSource: 'same_currency',
      exchangeRateDetails: null,
    };
  }
  const pair = autoRatePair(currency, baseCurrency);
  if (!pair) {
    const allowed = baseCurrency === 'ARS' ? 'ARS o USD' : baseCurrency;
    throw new ValidationError([], `Solo podés cargar movimientos en ${allowed}.`);
  }
  if (options.manualRate) {
    return {
      exchangeRate: options.manualRate,
      exchangeRateSource: 'manual',
      exchangeRateDetails: null,
    };
  }
  const rate = await getRate(pair, now(), fetcher);
  const paymentMode =
    options.paymentMode ?? (options.user.cardPaymentMode === 'dollars' ? 'dollars' : 'pesos');
  const { effectiveRate, details } = cardRate(rate.rate, {
    iibbPct: options.user.iibbRate,
    paymentMode,
  });
  return {
    exchangeRate: effectiveRate,
    exchangeRateSource: `${rate.source}:${pair.type}${rate.stale ? ':stale' : ''}`,
    exchangeRateDetails: details,
  };
}

async function load(db: Executor, userId: string, id: string): Promise<Transaction> {
  const row = await repo.findOne(db, userId, id);
  if (!row) throw new NotFoundError(NOT_FOUND);
  return toTransaction(row);
}

export async function createTransaction(
  userId: string,
  input: CreateInput,
  now: Clock,
  fetcher: RateFetcher,
): Promise<Transaction> {
  const db = getDb();
  const user = await requireUser(db, userId);
  const currency = input.currency ?? user.baseCurrency;
  await requireCategory(db, userId, input.categoryId, input.type);
  const snapshot = await resolveSnapshot(
    currency,
    user.baseCurrency,
    { manualRate: input.exchangeRate, paymentMode: input.paymentMode, user },
    now,
    fetcher,
  );
  assertBaseAmountFits(input.amount, snapshot.exchangeRate);

  const id = await guardCategory(() =>
    repo.insert(db, userId, {
      type: input.type,
      categoryId: input.categoryId,
      description: input.description,
      amount: input.amount,
      currency,
      baseCurrency: user.baseCurrency,
      ...snapshot,
      isRecurring: input.isRecurring,
      occurredAt: input.occurredAt ?? todayInTimeZone(user.timezone, now()),
    }),
  );
  return load(db, userId, id);
}

export async function listTransactions(
  userId: string,
  query: ListQuery,
  now: Clock,
): Promise<{ data: Transaction[]; meta: { month: string } }> {
  const db = getDb();
  const user = await requireUser(db, userId);
  const month = query.month ?? todayInTimeZone(user.timezone, now()).slice(0, 7);
  const rows = await repo.list(db, userId, {
    ...monthBounds(month),
    type: query.type,
    categoryId: query.categoryId,
  });
  return { data: rows.map(toTransaction), meta: { month } };
}

export async function updateTransaction(
  userId: string,
  id: string,
  input: UpdateInput,
  now: Clock,
  fetcher: RateFetcher,
): Promise<Transaction> {
  const db = getDb();
  const current = await repo.findOne(db, userId, id);
  if (!current) throw new NotFoundError(NOT_FOUND);
  const { tx } = current;

  const type = input.type ?? (tx.type as TransactionType);
  const categoryId = input.categoryId ?? tx.categoryId;
  if (categoryId !== tx.categoryId || type !== tx.type) {
    await requireCategory(db, userId, categoryId, type);
  }
  const currency = input.currency ?? tx.currency;
  if (input.exchangeRate !== undefined && currency === tx.baseCurrency) {
    throw new ValidationError([], 'Un movimiento en la moneda base no lleva cotización.');
  }
  // La moneda base es la del momento del registro: no cambia aunque el usuario cambie la suya.
  const recompute =
    input.currency !== undefined ||
    input.exchangeRate !== undefined ||
    input.paymentMode !== undefined;
  const snapshot: Snapshot = recompute
    ? await resolveSnapshot(
        currency,
        tx.baseCurrency,
        {
          manualRate: input.exchangeRate,
          paymentMode: input.paymentMode,
          user: await requireUser(db, userId),
        },
        now,
        fetcher,
      )
    : {
        exchangeRate: tx.exchangeRate,
        exchangeRateSource: tx.exchangeRateSource ?? 'same_currency',
        exchangeRateDetails: tx.exchangeRateDetails ?? null,
      };
  const amount = input.amount ?? tx.amount;
  assertBaseAmountFits(amount, snapshot.exchangeRate);

  await guardCategory(() =>
    repo.update(db, userId, id, {
      type,
      categoryId,
      description: input.description !== undefined ? input.description : tx.description,
      amount,
      currency,
      baseCurrency: tx.baseCurrency,
      ...snapshot,
      isRecurring: input.isRecurring ?? tx.isRecurring,
      occurredAt: input.occurredAt ?? tx.occurredAt,
    }),
  );
  return load(db, userId, id);
}

export async function deleteTransaction(userId: string, id: string): Promise<void> {
  if (!(await repo.remove(getDb(), userId, id))) throw new NotFoundError(NOT_FOUND);
}
