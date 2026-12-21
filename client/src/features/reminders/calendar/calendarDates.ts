import { addDays, daysInMonth, isoDateSchema, shiftMonth } from '@hub/shared';

/** Rango de fechas válido de la API (CU-20): el calendario no sale de él. */
export const MIN_DATE = '1900-01-01';
export const MAX_DATE = '2100-12-31';

export const inRange = (date: string) => date >= MIN_DATE && date <= MAX_DATE;
export const clampDate = (date: string) =>
  date < MIN_DATE ? MIN_DATE : date > MAX_DATE ? MAX_DATE : date;

/** `YYYY-MM-DD` válida o `null` (un valor inválido de la URL se ignora). */
export function validDate(value: string | null): string | null {
  return value !== null && isoDateSchema.safeParse(value).success ? value : null;
}

/** Mismo día del mes `delta` meses después; si no existe (31 → febrero), el último del mes. */
export function shiftMonthKeepingDay(date: string, delta: number): string {
  const month = shiftMonth(date.slice(0, 7), delta);
  const day = Math.min(Number(date.slice(8)), daysInMonth(month));
  return clampDate(`${month}-${String(day).padStart(2, '0')}`);
}

export const shiftWeekKeepingDay = (date: string, delta: number) =>
  clampDate(addDays(date, delta * 7));

const parts = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es-AR', { ...options, timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`),
  );

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "miércoles 9 de diciembre de 2026" (sin la coma que agrega Intl tras el día de la semana). */
export function fullDate(date: string): string {
  return `${parts(date, { weekday: 'long' })} ${parts(date, { day: 'numeric' })} de ${parts(date, { month: 'long' })} de ${parts(date, { year: 'numeric' })}`;
}

/** Nombre accesible de un día: la fecha completa y, si tiene, la cantidad de recordatorios. */
export function dayLabel(date: string, count: number): string {
  if (count === 0) return fullDate(date);
  return `${fullDate(date)}, ${count} ${count === 1 ? 'recordatorio' : 'recordatorios'}`;
}

/** "Diciembre 2026". */
export const monthTitle = (month: string) =>
  capitalize(`${parts(`${month}-01`, { month: 'long' })} ${month.slice(0, 4)}`);

/** "7 – 13 de diciembre de 2026", "30 de noviembre – 6 de diciembre de 2026". */
export function weekTitle(first: string, last: string): string {
  const short = (d: string) => `${Number(d.slice(8))} de ${parts(d, { month: 'long' })}`;
  const full = (d: string) => `${short(d)} de ${d.slice(0, 4)}`;
  if (first.slice(0, 4) !== last.slice(0, 4)) return `${full(first)} – ${full(last)}`;
  if (first.slice(0, 7) !== last.slice(0, 7)) return `${short(first)} – ${full(last)}`;
  return `${Number(first.slice(8))} – ${full(last)}`;
}
