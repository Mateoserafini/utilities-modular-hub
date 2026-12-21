import { z } from 'zod';

export const MIN_VALID_YEAR = 1900;
export const MAX_VALID_YEAR = 2100;

/** Fecha calendario YYYY-MM-DD válida entre 1900 y 2100 (rechaza 2026-02-30, 0000-01-01, 9999-12-31). */
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Fecha inválida.')
  .refine((value) => {
    const year = Number(value.slice(0, 4));
    if (year < MIN_VALID_YEAR || year > MAX_VALID_YEAR) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'Fecha inválida.');

export const monthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mes inválido (YYYY-MM).')
  .refine((value) => {
    const year = Number(value.slice(0, 4));
    return year >= MIN_VALID_YEAR && year <= MAX_VALID_YEAR;
  }, 'Mes inválido (YYYY-MM).');

/** "Hoy" en la zona horaria del usuario, no en UTC. */
export function todayInTimeZone(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function monthBounds(month: string): { from: string; to: string } {
  const [year, m] = month.split('-').map(Number) as [number, number];
  const next =
    m === 12
      ? `${String(year + 1).padStart(4, '0')}-01`
      : `${String(year).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}`;
  return { from: `${month}-01`, to: `${next}-01` };
}

export function shiftMonth(month: string, delta: number): string {
  const [year, m] = month.split('-').map(Number) as [number, number];
  const index = year * 12 + (m - 1) + delta;
  const targetYear = Math.floor(index / 12);
  const targetMonth = (((index % 12) + 12) % 12) + 1;
  const yearText =
    targetYear < 0
      ? `-${String(-targetYear).padStart(4, '0')}`
      : String(targetYear).padStart(4, '0');
  return `${yearText}-${String(targetMonth).padStart(2, '0')}`;
}

/** Suma (o resta) días a una fecha YYYY-MM-DD, sin pasar por la zona horaria. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Día de la semana de una fecha YYYY-MM-DD: 0 = domingo … 6 = sábado. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** Cantidad de días del mes `YYYY-MM`. */
export function daysInMonth(month: string): number {
  const [year, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, m, 0)).getUTCDate();
}

const partsFormats = new Map<string, Intl.DateTimeFormat>();

function partsOf(timeZone: string, instant: Date): Record<string, string> {
  let format = partsFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    partsFormats.set(timeZone, format);
  }
  const parts: Record<string, string> = {};
  for (const part of format.formatToParts(instant)) parts[part.type] = part.value;
  return parts;
}

/** Fecha (`YYYY-MM-DD`) y hora (`HH:MM`) locales de un instante en la zona horaria dada. */
export function localDateTimeInTimeZone(
  timeZone: string,
  instant: Date,
): { date: string; time: string } {
  const p = partsOf(timeZone, instant);
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** Desfase (ms) de la zona respecto de UTC en ese instante. */
function offsetMs(timeZone: string, instant: Date): number {
  const p = partsOf(timeZone, instant);
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
  );
  // Sin segundos: se compara contra el instante truncado al minuto.
  return asUtc - Math.floor(instant.getTime() / 60_000) * 60_000;
}

/**
 * Instante UTC de una fecha `YYYY-MM-DD` y hora `HH:MM` locales en una zona IANA.
 * Con horario de verano usa el desfase vigente en ese momento; una hora que no existe
 * (salto hacia adelante) se corre a la hora real siguiente.
 */
export function zonedDateTimeToUtc(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  const [hour, minute] = time.split(':').map(Number) as [number, number];
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const first = guess - offsetMs(timeZone, new Date(guess));
  const second = guess - offsetMs(timeZone, new Date(first));
  const resolved = new Date(second);
  const local = localDateTimeInTimeZone(timeZone, resolved);
  if (local.date === date && local.time === time) return resolved;
  // Hueco DST (salto hacia adelante): elegir el instante posterior al salto, nunca retroceder.
  return new Date(Math.max(first, second));
}
