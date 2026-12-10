import { z } from 'zod';
import { TRANSACTION_TYPES, categorySchema } from './categories';
import { isoDateSchema, monthSchema } from './dates';
import { CARD_PAYMENT_MODES } from './card-rate';
import { normalizeAmount, normalizeRate } from './money';
import { SUPPORTED_CURRENCIES } from './users';

export const amountSchema = z.string().transform((value, ctx) => {
  const normalized = normalizeAmount(value);
  if (!normalized) {
    ctx.addIssue({
      code: 'custom',
      message: 'El monto debe ser mayor a cero, con hasta 2 decimales.',
    });
    return z.NEVER;
  }
  return normalized;
});

const descriptionSchema = z
  .string()
  .trim()
  .max(160, 'Máximo 160 caracteres.')
  .nullable()
  .transform((value) => (value ? value : null));

const currencySchema = z.enum(SUPPORTED_CURRENCIES, { message: 'Moneda no soportada.' });

export const rateSchema = z.string().transform((value, ctx) => {
  const normalized = normalizeRate(value);
  if (!normalized) {
    ctx.addIssue({
      code: 'custom',
      message: 'La cotización debe ser mayor a cero, con hasta 4 decimales.',
    });
    return z.NEVER;
  }
  return normalized;
});

export const createTransactionInputSchema = z.object({
  type: z.enum(TRANSACTION_TYPES, { message: 'Tipo inválido.' }),
  amount: amountSchema,
  currency: currencySchema.optional(),
  /** Tasa manual: pisa la automática (ej. el valor real cobrado en el resumen). */
  exchangeRate: rateSchema.optional(),
  /** Pisa la preferencia del usuario solo para este movimiento. */
  paymentMode: z.enum(CARD_PAYMENT_MODES).optional(),
  categoryId: z.uuid({ message: 'Elegí una categoría.' }),
  description: descriptionSchema.default(null),
  occurredAt: isoDateSchema.optional(),
  isRecurring: z.boolean().default(false),
});
export type CreateTransactionInput = z.input<typeof createTransactionInputSchema>;

export const updateTransactionInputSchema = z
  .object({
    type: z.enum(TRANSACTION_TYPES),
    amount: amountSchema,
    currency: currencySchema,
    exchangeRate: rateSchema,
    paymentMode: z.enum(CARD_PAYMENT_MODES),
    categoryId: z.uuid({ message: 'Elegí una categoría.' }),
    description: descriptionSchema,
    occurredAt: isoDateSchema,
    isRecurring: z.boolean(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'No hay cambios para guardar.' });
export type UpdateTransactionInput = z.input<typeof updateTransactionInputSchema>;

export const transactionListQuerySchema = z.object({
  month: monthSchema.optional(),
  type: z.enum(TRANSACTION_TYPES).optional(),
  categoryId: z.uuid().optional(),
});

export const transactionSchema = z.object({
  id: z.uuid(),
  type: z.enum(TRANSACTION_TYPES),
  category: categorySchema.pick({ id: true, name: true, icon: true, color: true }).extend({
    archived: z.boolean(),
  }),
  description: z.string().nullable(),
  amount: z.string(),
  currency: z.string(),
  baseCurrency: z.string(),
  exchangeRate: z.string(),
  exchangeRateSource: z.string().nullable(),
  exchangeRateDetails: z
    .object({
      officialRate: z.string(),
      ivaPct: z.string(),
      iibbPct: z.string(),
      gananciasPct: z.string(),
      paymentMode: z.enum(CARD_PAYMENT_MODES),
    })
    .nullable(),
  baseAmount: z.string(),
  isRecurring: z.boolean(),
  occurredAt: z.string(),
});
export type Transaction = z.infer<typeof transactionSchema>;

export const transactionResponseSchema = z.object({ data: transactionSchema });
export const transactionListResponseSchema = z.object({
  data: z.array(transactionSchema),
  meta: z.object({ month: z.string() }),
});

export const monthlyReportQuerySchema = z.object({ month: monthSchema.optional() });

export const categoryTotalSchema = z.object({
  categoryId: z.uuid(),
  name: z.string(),
  icon: z.string(),
  color: z.string(),
  type: z.enum(TRANSACTION_TYPES),
  archived: z.boolean(),
  total: z.string(),
  /** Porcentaje dentro de su tipo (gastos o ingresos), con 1 decimal. */
  percentage: z.string(),
});
export type CategoryTotal = z.infer<typeof categoryTotalSchema>;

/** Totales del mes de los movimientos guardados con otra moneda base, sin convertir. */
export const otherCurrencyTotalSchema = z.object({
  currency: z.string(),
  income: z.string(),
  expense: z.string(),
  balance: z.string(),
  count: z.number().int(),
});
export type OtherCurrencyTotal = z.infer<typeof otherCurrencyTotalSchema>;

export const monthlyReportSchema = z.object({
  month: z.string(),
  currency: z.string(),
  income: z.string(),
  expense: z.string(),
  balance: z.string(),
  byCategory: z.array(categoryTotalSchema),
  /**
   * Movimientos del mes registrados con otra moneda base: quedan fuera de los totales
   * principales y se totalizan aparte en `otherCurrencies`.
   */
  excludedCount: z.number().int(),
  /** Un total por cada otra moneda base del mes, ordenado por código de moneda. */
  otherCurrencies: z.array(otherCurrencyTotalSchema),
});
export type MonthlyReport = z.infer<typeof monthlyReportSchema>;

export const monthlyReportResponseSchema = z.object({ data: monthlyReportSchema });
