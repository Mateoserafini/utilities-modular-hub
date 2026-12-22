import { z } from 'zod';
import { SUPPORTED_CURRENCIES } from './users';

// Dividir gastos (CU-14): cálculo puro y exacto en centavos (BigInt), sin float ni persistencia.

const AMOUNT = /^(\d{1,12})(?:[.,](\d{1,2}))?$/;
const AMOUNT_MESSAGE = 'El monto debe ser un número mayor o igual a 0, con hasta 2 decimales.';

/** Parte entera (con "-" si es negativo) y hasta 2 decimales → centavos. */
export const toCents = (integer: string, decimals: string) =>
  BigInt(integer + decimals.padEnd(2, '0'));

/** Centavos → "1234.50" (con "-" adelante si es negativo). */
export function formatCents(cents: bigint): string {
  const negative = cents < 0n;
  const text = (negative ? -cents : cents).toString().padStart(3, '0');
  return `${negative ? '-' : ''}${text.slice(0, -2)}.${text.slice(-2)}`;
}

const splitAmountSchema = z.string().transform((value, ctx) => {
  const trimmed = value.trim();
  if (trimmed === '') return '0.00';
  const match = AMOUNT.exec(trimmed);
  if (!match) {
    ctx.addIssue({ code: 'custom', message: AMOUNT_MESSAGE });
    return z.NEVER;
  }
  return formatCents(toCents(match[1]!, match[2] ?? ''));
});

export const splitParticipantSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Poné un nombre a cada persona.')
    .max(60, 'El nombre es muy largo.'),
  amount: splitAmountSchema,
});

export const splitInputSchema = z
  .object({
    currency: z.enum(SUPPORTED_CURRENCIES, { message: 'Moneda no soportada.' }),
    participants: z
      .array(splitParticipantSchema)
      .min(2, 'Agregá al menos 2 personas para dividir.'),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    for (const { name } of value.participants) {
      const key = name.toLowerCase();
      if (name && seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['participants'],
          message: 'Hay nombres repetidos: cada persona necesita un nombre distinto.',
        });
        return;
      }
      seen.add(key);
    }
  });
export type SplitInput = z.infer<typeof splitInputSchema>;

export interface SplitParticipantResult {
  name: string;
  paid: string;
  share: string;
  balance: string;
}

export interface SplitTransfer {
  from: string;
  to: string;
  amount: string;
}

export interface SplitResult {
  total: string;
  /** Parte base (total / n redondeada hacia abajo); con centavos sobrantes algunos pagan 1 centavo más. */
  each: string;
  /** `true` si el total se reparte sin centavos sobrantes. */
  exact: boolean;
  participants: SplitParticipantResult[];
  transfers: SplitTransfer[];
}

/**
 * Parte iguales: los centavos sobrantes van de a uno, en el orden de las filas.
 * Los pagos salen del voraz: el mayor deudor paga al mayor acreedor (empate: el primero).
 */
export function splitExpenses({ participants }: SplitInput): SplitResult {
  const n = BigInt(participants.length);
  const paid = participants.map((p) => {
    const [integer = '0', decimals = ''] = p.amount.split('.');
    return toCents(integer, decimals);
  });
  const total = paid.reduce((sum, v) => sum + v, 0n);
  const base = total / n;
  const remainder = Number(total % n);
  const shares = participants.map((_, i) => base + (i < remainder ? 1n : 0n));
  const balances = paid.map((v, i) => v - shares[i]!);
  const transfers: SplitTransfer[] = greedySettlement(balances).map((t) => ({
    from: participants[t.from]!.name,
    to: participants[t.to]!.name,
    amount: formatCents(t.amount),
  }));

  return {
    total: formatCents(total),
    each: formatCents(base),
    exact: remainder === 0,
    participants: participants.map((p, i) => ({
      name: p.name,
      paid: formatCents(paid[i]!),
      share: formatCents(shares[i]!),
      balance: formatCents(balances[i]!),
    })),
    transfers,
  };
}

/**
 * Pagos voraces sobre saldos en centavos (positivo = le deben): el mayor deudor paga al mayor
 * acreedor (empate: el primero). `from` y `to` son índices de `balances`, que no se modifica.
 */
export function greedySettlement(balances: readonly bigint[]) {
  const owed = [...balances];
  const transfers: { from: number; to: number; amount: bigint }[] = [];
  for (;;) {
    const debtor = largestIn(owed, -1n);
    const creditor = largestIn(owed, 1n);
    if (debtor === -1 || creditor === -1) return transfers;
    const debt = -owed[debtor]!;
    const credit = owed[creditor]!;
    const amount = debt < credit ? debt : credit;
    owed[debtor] = owed[debtor]! + amount;
    owed[creditor] = owed[creditor]! - amount;
    transfers.push({ from: debtor, to: creditor, amount });
  }
}

/** Índice del mayor saldo con el signo pedido (1 = acreedor, −1 = deudor); el primero si empatan. */
function largestIn(values: bigint[], sign: 1n | -1n): number {
  let best = -1;
  values.forEach((v, i) => {
    if (v * sign > 0n && (best === -1 || v * sign > values[best]! * sign)) best = i;
  });
  return best;
}

export const SPLIT_SETTLED_MESSAGE = 'No hay deudas: están todos a mano.';

/** Texto plano para pegar en el grupo; `format` da el formato de dinero de quien lo muestra. */
export function buildSplitMessage(result: SplitResult, format: (amount: string) => string): string {
  const each = `${result.exact ? '' : 'aprox. '}${format(result.each)}`;
  const lines = [`Total: ${format(result.total)} · cada uno: ${each}`];
  if (result.transfers.length === 0) lines.push(SPLIT_SETTLED_MESSAGE);
  for (const t of result.transfers) {
    lines.push(`• ${t.from} le paga ${format(t.amount)} a ${t.to}`);
  }
  return lines.join('\n');
}
