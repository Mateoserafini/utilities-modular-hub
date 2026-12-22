/**
 * Precio en pesos de un gasto en USD pagado con tarjeta argentina (como impuestito.org):
 * cotización oficial + IVA 21 % + IIBB (según provincia) + percepción de Ganancias 30 %
 * solo si el resumen se paga en pesos. Aritmética decimal exacta con BigInt: nunca float.
 */
export const CARD_PAYMENT_MODES = ['pesos', 'dollars'] as const;
export type CardPaymentMode = (typeof CARD_PAYMENT_MODES)[number];

export const IVA_PCT = '21.00';
export const GANANCIAS_PCT = '30.00';

export interface CardRateDetails {
  officialRate: string;
  ivaPct: string;
  iibbPct: string;
  gananciasPct: string;
  paymentMode: CardPaymentMode;
}

function toUnits(value: string, scale: number): bigint {
  const [integer = '0', decimals = ''] = value.split('.');
  return BigInt(integer + decimals.padEnd(scale, '0').slice(0, scale));
}

function fromUnits(units: bigint, scale: number): string {
  const text = units.toString().padStart(scale + 1, '0');
  return `${text.slice(0, -scale)}.${text.slice(-scale)}`;
}

/** División entera con redondeo half-up (valores no negativos). */
function divRound(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

export function cardRate(
  officialRate: string,
  options: { iibbPct: string; paymentMode: CardPaymentMode },
): { effectiveRate: string; details: CardRateDetails } {
  const gananciasPct = options.paymentMode === 'pesos' ? GANANCIAS_PCT : '0.00';
  const totalPct = toUnits(IVA_PCT, 2) + toUnits(options.iibbPct, 2) + toUnits(gananciasPct, 2);
  const effective = divRound(toUnits(officialRate, 4) * (10000n + totalPct), 10000n);
  return {
    effectiveRate: fromUnits(effective, 4),
    details: {
      officialRate: fromUnits(toUnits(officialRate, 4), 4),
      ivaPct: IVA_PCT,
      iibbPct: fromUnits(toUnits(options.iibbPct, 2), 2),
      gananciasPct,
      paymentMode: options.paymentMode,
    },
  };
}

export interface CardBreakdown {
  withoutTaxes: string;
  iva: string;
  iibb: string;
  ganancias: string;
  /** Igual a ROUND(amount × tasa efectiva, 2): lo que se guarda como base_amount. */
  total: string;
}

export function cardBreakdown(amount: string, details: CardRateDetails): CardBreakdown {
  const amountUnits = toUnits(amount, 2);
  const base = divRound(amountUnits * toUnits(details.officialRate, 4), 10000n);
  const { effectiveRate } = cardRate(details.officialRate, details);
  const total = divRound(amountUnits * toUnits(effectiveRate, 4), 10000n);
  const pcts = [details.ivaPct, details.iibbPct, details.gananciasPct].map((p) => toUnits(p, 2));
  const taxes = pcts.map((pct) => divRound(base * pct, 10000n));
  // El último impuesto presente absorbe el redondeo: las líneas suman exactamente el total.
  const last = pcts.findLastIndex((pct) => pct > 0n);
  taxes[last] = taxes.reduce((rest, tax, i) => (i === last ? rest : rest - tax), total - base);
  const [iva, iibb, ganancias] = taxes.map((tax) => fromUnits(tax, 2)) as [string, string, string];
  return { withoutTaxes: fromUnits(base, 2), iva, iibb, ganancias, total: fromUnits(total, 2) };
}

const PERCENT = /^(\d{1,2})(?:[.,](\d{1,2}))?$/;

/** Porcentaje de IIBB: 0 a 10, hasta 2 decimales → "2.00". */
export function normalizePercent(input: string): string | null {
  const match = PERCENT.exec(input.trim());
  if (!match) return null;
  const value = `${Number(match[1])}.${(match[2] ?? '').padEnd(2, '0')}`;
  return toUnits(value, 2) <= 1000n ? value : null;
}
