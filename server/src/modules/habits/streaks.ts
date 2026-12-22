import type { FrequencyType } from '@hub/shared';

/**
 * Rachas de hábitos como funciones puras sobre fechas locales 'YYYY-MM-DD'.
 * Las fechas ya vienen en la zona horaria del usuario, así que se operan como días de calendario
 * (en UTC solo para la aritmética, sin horas involucradas).
 */
export interface Frequency {
  frequencyType: FrequencyType;
  targetDays: number[] | null;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 1 = lunes … 7 = domingo. */
export function isoWeekday(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

export function isTargetDay(frequency: Frequency, date: string): boolean {
  if (frequency.frequencyType === 'daily' || !frequency.targetDays?.length) return true;
  return frequency.targetDays.includes(isoWeekday(date));
}

/**
 * Día objetivo más cercano hacia atrás (-1) o adelante (1). Los días se repiten cada semana: con
 * datos corruptos (ningún día válido) se corta a los 7 pasos en lugar de no terminar.
 */
function adjacentTarget(frequency: Frequency, date: string, step: 1 | -1): string {
  let d = addDays(date, step);
  for (let i = 1; i < 7 && !isTargetDay(frequency, d); i++) d = addDays(d, step);
  return d;
}

const previousTarget = (frequency: Frequency, date: string) => adjacentTarget(frequency, date, -1);
const nextTarget = (frequency: Frequency, date: string) => adjacentTarget(frequency, date, 1);

export function computeStreaks(
  frequency: Frequency,
  doneDates: readonly string[],
  referenceDate: string,
): { currentStreak: number; bestStreak: number } {
  const done = new Set(doneDates.filter((d) => d <= referenceDate && isTargetDay(frequency, d)));

  // Racha actual: hacia atrás por días objetivo. Si el día de referencia toca y todavía no se
  // marcó, se arranca desde el objetivo anterior para no mostrar 0 con el día en curso.
  let cursor = isTargetDay(frequency, referenceDate)
    ? referenceDate
    : previousTarget(frequency, referenceDate);
  if (cursor === referenceDate && !done.has(cursor)) cursor = previousTarget(frequency, cursor);
  let currentStreak = 0;
  while (done.has(cursor)) {
    currentStreak += 1;
    cursor = previousTarget(frequency, cursor);
  }

  // Mejor racha: corridas de días objetivo consecutivos.
  let bestStreak = 0;
  let run = 0;
  let previous: string | null = null;
  for (const date of [...done].sort()) {
    run = previous !== null && nextTarget(frequency, previous) === date ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
    previous = date;
  }

  return { currentStreak, bestStreak: Math.max(bestStreak, currentStreak) };
}

export function weekMatrix(
  frequency: Frequency,
  doneDates: readonly string[],
  referenceDate: string,
): { date: string; done: boolean; target: boolean }[] {
  const done = new Set(doneDates);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(referenceDate, i - 6);
    return { date, done: done.has(date), target: isTargetDay(frequency, date) };
  });
}
