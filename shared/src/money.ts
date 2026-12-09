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
