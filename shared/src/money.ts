const AMOUNT = /^(\d{1,12})(?:[.,](\d{1,2}))?$/;

/**
 * Normaliza un monto escrito por el usuario a string con 2 decimales ("1500,5" → "1500.50").
 * Nunca pasa por float. Devuelve null si no es un monto positivo válido para NUMERIC(14,2).
 */
export function normalizeAmount(input: string): string | null {
  const match = AMOUNT.exec(input.trim());
  if (!match) return null;
  const integer = match[1]!.replace(/^0+(?=\d)/, '');
  const decimals = (match[2] ?? '').padEnd(2, '0');
  if (/^0+$/.test(integer) && decimals === '00') return null;
  return `${integer}.${decimals}`;
}

const RATE = /^(\d{1,10})(?:[.,](\d{1,4}))?$/;

/** Normaliza una cotización a string con 4 decimales (NUMERIC(14,4)). */
export function normalizeRate(input: string): string | null {
  const match = RATE.exec(input.trim());
  if (!match) return null;
  const integer = match[1]!.replace(/^0+(?=\d)/, '');
  const decimals = (match[2] ?? '').padEnd(4, '0');
  if (/^0+$/.test(integer) && /^0+$/.test(decimals)) return null;
  return `${integer}.${decimals}`;
}

/**
 * ROUND(amount × rate, 2) con BigInt, igual que el base_amount que calcula el server con NUMERIC.
 * Espera `amount` normalizado (2 decimales) y `rate` normalizada (4 decimales). Nunca float.
 */
export function convertAmount(amount: string, rate: string): string {
  const units = (value: string, scale: number) => {
    const [integer = '0', decimals = ''] = value.split('.');
    return BigInt(integer + decimals.padEnd(scale, '0').slice(0, scale));
  };
  const cents = (units(amount, 2) * units(rate, 4) + 5000n) / 10000n;
  const text = cents.toString().padStart(3, '0');
  return `${text.slice(0, -2)}.${text.slice(-2)}`;
}
