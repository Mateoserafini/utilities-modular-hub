import { z } from 'zod';

// Cómo pagar (CU-15): comparador de contado vs. cuotas por valor presente. Puro, sin persistencia.
// Los montos viajan en centavos exactos (BigInt) y como strings "1234.50"; el descuento usa
// números JS solo por dentro y todo monto devuelto se redondea half-up a centavos.

const AMOUNT = /^(\d{1,12})(?:[.,](\d{1,2}))?$/;
const PERCENT = /^(\d{1,4})(?:[.,](\d{1,2}))?$/;
const INSTALLMENTS = /^\d{1,3}$/;

export const MAX_INSTALLMENTS = 60;
export const MAX_ANNUAL_RATE = 1000;
/** Tope de la tasa implícita que se busca (% anual); más que eso se informa como "huge". */
export const MAX_IMPLIED_RATE = 100000;

const AMOUNT_MESSAGE = 'El monto debe ser un número mayor a 0, con hasta 2 decimales.';
const INSTALLMENTS_MESSAGE = `Las cuotas deben ser un número entero entre 1 y ${MAX_INSTALLMENTS}.`;
const RATE_MESSAGE = `La tasa anual debe ser un número entre 0 y ${MAX_ANNUAL_RATE}, con hasta 2 decimales.`;
const SURCHARGE_MESSAGE = `El recargo debe ser un número entre 0 y ${MAX_ANNUAL_RATE}, con hasta 2 decimales.`;
const INCOMPLETE_PLAN_MESSAGE = 'Completá la cantidad de cuotas y el valor de cada plan.';
const NO_REFERENCE_MESSAGE = 'Para calcular el recargo cargá el precio de lista o el de efectivo.';
const NOTHING_MESSAGE = 'Cargá al menos un precio o un plan en cuotas.';

/** "1234.50" → 123450n (espera 2 decimales, con "-" opcional). */
const toCents = (amount: string) => BigInt(amount.replace('.', ''));

/** Centavos → "1234.50" (con "-" adelante si es negativo). */
function formatCents(cents: bigint): string {
  const negative = cents < 0n;
  const text = (negative ? -cents : cents).toString().padStart(3, '0');
  return `${negative ? '-' : ''}${text.slice(0, -2)}.${text.slice(-2)}`;
}

/** a / b (b > 0) redondeado half-up (lejos del cero). */
function divRound(a: bigint, b: bigint): bigint {
  return a >= 0n ? (2n * a + b) / (2n * b) : -((-2n * a + b) / (2n * b));
}

/** "12,5" → "12.50" (null si no es un número con ≤ 2 decimales); sin chequear rango. */
function normalize(pattern: RegExp, value: string): string | null {
  const match = pattern.exec(value.trim());
  if (!match) return null;
  return `${match[1]!.replace(/^0+(?=\d)/, '')}.${(match[2] ?? '').padEnd(2, '0')}`;
}

const optionalAmount = z.string().transform((value, ctx) => {
  if (value.trim() === '') return null;
  const normalized = normalize(AMOUNT, value);
  if (normalized === null || toCents(normalized) <= 0n) {
    ctx.addIssue({ code: 'custom', message: AMOUNT_MESSAGE });
    return z.NEVER;
  }
  return normalized;
});

/** Porcentaje 0..1000 con ≤ 2 decimales, normalizado a "50.00". */
function percentOf(value: string): string | null {
  const normalized = normalize(PERCENT, value);
  if (normalized === null || toCents(normalized) > BigInt(MAX_ANNUAL_RATE * 100)) return null;
  return normalized;
}

const annualRateSchema = z.string().transform((value, ctx) => {
  if (value.trim() === '') return null;
  const percent = percentOf(value);
  if (percent === null) {
    ctx.addIssue({ code: 'custom', message: RATE_MESSAGE });
    return z.NEVER;
  }
  return percent;
});

export const PLAN_MODES = ['total', 'installment', 'surcharge'] as const;
export type PlanMode = (typeof PLAN_MODES)[number];

export const paymentPlanSchema = z
  .object({
    installments: z.string(),
    mode: z.enum(PLAN_MODES),
    value: z.string(),
  })
  .transform((plan, ctx) => {
    if (plan.installments.trim() === '' || plan.value.trim() === '') {
      ctx.addIssue({ code: 'custom', message: INCOMPLETE_PLAN_MESSAGE });
      return z.NEVER;
    }
    const count = INSTALLMENTS.test(plan.installments.trim()) ? Number(plan.installments) : 0;
    if (count < 1 || count > MAX_INSTALLMENTS) {
      ctx.addIssue({ code: 'custom', message: INSTALLMENTS_MESSAGE });
      return z.NEVER;
    }
    let value: string | null;
    if (plan.mode === 'surcharge') {
      value = percentOf(plan.value);
      if (value === null) ctx.addIssue({ code: 'custom', message: SURCHARGE_MESSAGE });
    } else {
      value = normalize(AMOUNT, plan.value);
      if (value === null || toCents(value) <= 0n) {
        value = null;
        ctx.addIssue({ code: 'custom', message: AMOUNT_MESSAGE });
      }
    }
    if (value === null) return z.NEVER;
    return { installments: count, mode: plan.mode, value };
  });

export const paymentInputSchema = z
  .object({
    listPrice: optionalAmount,
    cash: optionalAmount,
    transfer: optionalAmount,
    debit: optionalAmount,
    annualRate: annualRateSchema,
    plans: z.array(paymentPlanSchema),
  })
  .superRefine((value, ctx) => {
    if (
      value.plans.some((p) => p.mode === 'surcharge') &&
      value.listPrice === null &&
      value.cash === null
    ) {
      ctx.addIssue({ code: 'custom', path: ['plans'], message: NO_REFERENCE_MESSAGE });
    }
    if (
      value.cash === null &&
      value.transfer === null &&
      value.debit === null &&
      value.plans.length === 0
    ) {
      ctx.addIssue({ code: 'custom', message: NOTHING_MESSAGE });
    }
  });
export type PaymentInput = z.output<typeof paymentInputSchema>;
export type PaymentPlanInput = PaymentInput['plans'][number];

export interface PlanValues {
  installments: number;
  total: string;
  installment: string;
  /** Recargo % sobre la referencia (negativo si es más barato); null sin referencia. */
  surchargePercent: string | null;
}

/** Deriva total, cuota y recargo desde el que eligió el usuario. `reference`: precio de lista o efectivo. */
export function derivePlan(plan: PaymentPlanInput, reference: string | null): PlanValues {
  const n = BigInt(plan.installments);
  const ref = reference === null ? null : toCents(reference);
  let total: bigint;
  let installment: bigint;
  if (plan.mode === 'installment') {
    installment = toCents(plan.value);
    total = installment * n;
  } else {
    if (plan.mode === 'surcharge') {
      if (ref === null) throw new Error('El recargo necesita un precio de referencia.');
      total = divRound(ref * (10000n + toCents(plan.value)), 10000n);
    } else {
      total = toCents(plan.value);
    }
    installment = divRound(total, n);
  }
  return {
    installments: plan.installments,
    total: formatCents(total),
    installment: formatCents(installment),
    surchargePercent:
      ref === null || ref <= 0n ? null : formatCents(divRound((total - ref) * 10000n, ref)),
  };
}

const monthlyFactor = (annualPercent: number) => (1 + annualPercent / 100) ** (1 / 12);

/** Valor presente en centavos (float) de `n` cuotas de `totalCents / n` a la tasa mensual `m`. */
function presentValueRaw(totalCents: number, n: number, monthly: number): number {
  const each = totalCents / n;
  let sum = 0;
  for (let k = 1; k <= n; k++) sum += each / (1 + monthly) ** k;
  return sum;
}

/**
 * Valor presente de un plan: cuota `total / n` pagada al mes 1..n, descontada a la tasa anual
 * (`m = (1 + anual)^(1/12) − 1`). Con 0 % es el total exacto. Redondeado half-up a centavos.
 */
export function presentValue(total: string, installments: number, annualPercent: number): string {
  const totalCents = toCents(total);
  if (annualPercent === 0) return formatCents(totalCents);
  const raw = presentValueRaw(Number(totalCents), installments, monthlyFactor(annualPercent) - 1);
  return formatCents(BigInt(Math.floor(raw + 0.5)));
}

export type ImpliedRate =
  | { kind: 'rate'; percent: string }
  /** El plan cuesta menos que pagar de contado: no hay tasa implícita. */
  | { kind: 'cheaper' }
  /** La tasa implícita supera `MAX_IMPLIED_RATE` % anual. */
  | { kind: 'huge' };

/** Tasa anual que iguala el valor presente del plan con el precio contado (bisección acotada). */
export function impliedAnnualRate(
  total: string,
  installments: number,
  upfront: string,
): ImpliedRate {
  const totalCents = toCents(total);
  const upfrontCents = toCents(upfront);
  if (totalCents < upfrontCents) return { kind: 'cheaper' };
  if (totalCents === upfrontCents) return { kind: 'rate', percent: '0.00' };
  const target = Number(upfrontCents);
  const totalNumber = Number(totalCents);
  let high = monthlyFactor(MAX_IMPLIED_RATE) - 1;
  if (presentValueRaw(totalNumber, installments, high) > target) return { kind: 'huge' };
  let low = 0;
  for (let i = 0; i < 200; i++) {
    const mid = (low + high) / 2;
    if (presentValueRaw(totalNumber, installments, mid) > target) low = mid;
    else high = mid;
  }
  const annual = ((1 + (low + high) / 2) ** 12 - 1) * 100;
  return { kind: 'rate', percent: annual.toFixed(2) };
}

export type PaymentOptionKind = 'cash' | 'transfer' | 'debit' | 'plan';

export interface PaymentOption {
  kind: PaymentOptionKind;
  label: string;
  /** Posición del plan entre los planes cargados; null para contado. */
  planIndex: number | null;
  total: string;
  presentValue: string;
  installments: number | null;
  installment: string | null;
  surchargePercent: string | null;
  /** Solo planes, y solo si hay un precio contado con el que compararlos. */
  impliedRate: ImpliedRate | null;
}

export type BreakEven =
  | { kind: 'none' }
  /** Menor tasa implícita entre los planes: por debajo conviene el contado. */
  | { kind: 'rate'; percent: string }
  /** Hay un plan sin interés: con cualquier tasa mayor a 0 % conviene en cuotas. */
  | { kind: 'free' }
  /** Un plan sale más barato que el contado. */
  | { kind: 'always'; installments: number }
  /** Todos los planes superan el tope de tasa implícita. */
  | { kind: 'huge' };

export interface PaymentAnalysis {
  /** Tasa anual usada ("50.00"). */
  annualRate: string;
  /** `true` si el usuario no cargó la tasa y se asumió 0 %. */
  rateAssumed: boolean;
  /** Precio contra el que se calculó el recargo: el de lista o, si falta, el de efectivo. */
  reference: { source: 'list' | 'cash'; amount: string } | null;
  /** Ordenadas por valor presente; la primera es la recomendada. */
  options: PaymentOption[];
  /** Valor presente de la siguiente − el de la recomendada; null con una sola opción. */
  saving: string | null;
  breakEven: BreakEven;
}

const UPFRONT: { kind: 'cash' | 'transfer' | 'debit'; label: string; phrase: string }[] = [
  { kind: 'cash', label: 'Efectivo', phrase: 'en efectivo' },
  { kind: 'transfer', label: 'Transferencia', phrase: 'por transferencia' },
  { kind: 'debit', label: 'Débito', phrase: 'con débito' },
];

const installmentsLabel = (n: number) => `${n} ${n === 1 ? 'cuota' : 'cuotas'}`;

function phrase(option: PaymentOption): string {
  if (option.kind === 'plan') return `en ${option.label}`;
  return UPFRONT.find((u) => u.kind === option.kind)!.phrase;
}

/** Ordena por valor presente; ante empate, contado (efectivo, transferencia, débito) y luego planes en el orden cargado. */
export function comparePayments(input: PaymentInput): PaymentAnalysis {
  const rate = input.annualRate ?? '0.00';
  const annual = Number(rate);
  const reference: PaymentAnalysis['reference'] =
    input.listPrice !== null
      ? { source: 'list', amount: input.listPrice }
      : input.cash !== null
        ? { source: 'cash', amount: input.cash }
        : null;

  const upfrontPrices = UPFRONT.flatMap((u) => (input[u.kind] === null ? [] : [input[u.kind]!]));
  const cheapestUpfront = upfrontPrices.reduce<string | null>(
    (best, price) => (best === null || toCents(price) < toCents(best) ? price : best),
    null,
  );

  const upfront: PaymentOption[] = UPFRONT.flatMap((u) => {
    const price = input[u.kind];
    if (price === null) return [];
    return [
      {
        kind: u.kind,
        label: u.label,
        planIndex: null,
        total: price,
        presentValue: price,
        installments: null,
        installment: null,
        surchargePercent: null,
        impliedRate: null,
      },
    ];
  });
  const plans: PaymentOption[] = input.plans.map((plan, planIndex) => {
    const values = derivePlan(plan, reference?.amount ?? null);
    return {
      kind: 'plan',
      label: installmentsLabel(values.installments),
      planIndex,
      total: values.total,
      presentValue: presentValue(values.total, values.installments, annual),
      installments: values.installments,
      installment: values.installment,
      surchargePercent: values.surchargePercent,
      impliedRate:
        cheapestUpfront === null
          ? null
          : impliedAnnualRate(values.total, values.installments, cheapestUpfront),
    };
  });

  const options = [...upfront, ...plans].sort((a, b) => {
    const diff = toCents(a.presentValue) - toCents(b.presentValue);
    return diff < 0n ? -1 : diff > 0n ? 1 : 0;
  });

  return {
    annualRate: rate,
    rateAssumed: input.annualRate === null,
    reference,
    options,
    saving:
      options.length < 2
        ? null
        : formatCents(toCents(options[1]!.presentValue) - toCents(options[0]!.presentValue)),
    breakEven: breakEvenOf(options.filter((o) => o.kind === 'plan')),
  };
}

function breakEvenOf(plans: PaymentOption[]): BreakEven {
  const cheaper = plans.find((p) => p.impliedRate?.kind === 'cheaper');
  if (cheaper) return { kind: 'always', installments: cheaper.installments! };
  let lowest: string | null = null;
  for (const p of plans) {
    if (
      p.impliedRate?.kind === 'rate' &&
      (lowest === null || Number(p.impliedRate.percent) < Number(lowest))
    ) {
      lowest = p.impliedRate.percent;
    }
  }
  if (lowest !== null)
    return lowest === '0.00' ? { kind: 'free' } : { kind: 'rate', percent: lowest };
  return plans.some((p) => p.impliedRate?.kind === 'huge') ? { kind: 'huge' } : { kind: 'none' };
}

/** "50.00" → "50", "39.18" → "39,18" (para mostrar). */
export function formatPercent(percent: string): string {
  const [integer = '0', decimals = ''] = percent.split('.');
  const trimmed = decimals.replace(/0+$/, '');
  return trimmed === '' ? integer : `${integer},${trimmed}`;
}

/** Explicación de una línea; `format` da el formato de dinero de quien la muestra. */
export function buildPaymentExplanation(
  analysis: PaymentAnalysis,
  format: (amount: string) => string,
): string {
  const [best, next] = analysis.options as [PaymentOption, PaymentOption | undefined];
  const prefix = `Con ${formatPercent(analysis.annualRate)} % anual,`;
  if (!next) return `${prefix} pagar ${phrase(best)} vale hoy ${format(best.presentValue)}.`;
  if (analysis.saving === '0.00') {
    return `${prefix} pagar ${phrase(best)} o ${phrase(next)} sale lo mismo hoy (${format(best.presentValue)}).`;
  }
  return `${prefix} conviene pagar ${phrase(best)}: vale hoy ${format(best.presentValue)}, ${format(analysis.saving!)} menos que pagar ${phrase(next)}.`;
}

/** Frase del punto de equilibrio; null si no hay contado contra el que comparar o no hay planes. */
export function buildBreakEvenSentence(analysis: PaymentAnalysis): string | null {
  const { breakEven } = analysis;
  switch (breakEven.kind) {
    case 'none':
      return null;
    case 'rate':
      return `Con una tasa menor a ${formatPercent(breakEven.percent)} % anual conviene pagar de contado.`;
    case 'free':
      return 'Sin interés: con cualquier tasa mayor a 0 % conviene pagar en cuotas.';
    case 'always':
      return `Con cualquier tasa conviene pagar en ${installmentsLabel(breakEven.installments)}: sale más barato que el contado.`;
    case 'huge':
      return `Conviene pagar de contado salvo que tu tasa supere ${MAX_IMPLIED_RATE.toLocaleString('es-AR')} % anual.`;
  }
}
