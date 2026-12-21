import { type Recurrence, type ReminderLike } from '@hub/shared';

/** 0 = domingo … 6 = sábado, en el orden en que se muestran (lunes primero). */
export const WEEKDAYS = [
  { value: 1, short: 'Lu', abbr: 'lun', label: 'Lunes' },
  { value: 2, short: 'Ma', abbr: 'mar', label: 'Martes' },
  { value: 3, short: 'Mi', abbr: 'mié', label: 'Miércoles' },
  { value: 4, short: 'Ju', abbr: 'jue', label: 'Jueves' },
  { value: 5, short: 'Vi', abbr: 'vie', label: 'Viernes' },
  { value: 6, short: 'Sá', abbr: 'sáb', label: 'Sábado' },
  { value: 0, short: 'Do', abbr: 'dom', label: 'Domingo' },
] as const;

export const RECURRENCE_OPTIONS: { value: Recurrence; label: string }[] = [
  { value: 'none', label: 'No se repite' },
  { value: 'daily', label: 'Todos los días' },
  { value: 'weekly', label: 'Cada semana' },
  { value: 'monthly', label: 'Cada mes' },
];

/** Cuánto antes de su hora avisa un recordatorio con hora (`null` = sin aviso). */
export const NOTIFY_BEFORE_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: 'Sin aviso' },
  { value: 0, label: 'A su hora' },
  { value: 5, label: '5 min antes' },
  { value: 15, label: '15 min antes' },
  { value: 30, label: '30 min antes' },
  { value: 60, label: '1 hora antes' },
  { value: 1440, label: '1 día antes' },
];

const MS_PER_DAY = 86_400_000;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MS_PER_DAY);
}

const longDate = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Fecha completa para el tooltip: "miércoles, 9 de diciembre de 2026". */
export function absoluteDate(date: string): string {
  return longDate.format(new Date(`${date}T12:00:00Z`));
}

/** "hoy", "mañana", "ayer", "en 3 días", "hace 4 días", "en 2 meses". */
export function relativeDate(date: string, today: string): string {
  const diff = daysBetween(today, date);
  if (diff === 0) return 'hoy';
  if (diff === 1) return 'mañana';
  if (diff === -1) return 'ayer';
  if (diff < 0) {
    return -diff < 60 ? `hace ${-diff} días` : `hace ${Math.round(-diff / 30.44)} meses`;
  }
  if (diff < 14) return `en ${diff} días`;
  if (diff < 60) return `en ${Math.floor(diff / 7)} semanas`;
  return `en ${Math.round(diff / 30.44)} meses`;
}

export function recurrenceLabel(reminder: Pick<ReminderLike, 'recurrence' | 'weekdays'>): string {
  if (reminder.recurrence === 'daily') return 'Todos los días';
  if (reminder.recurrence === 'monthly') return 'Cada mes';
  if (reminder.recurrence === 'weekly') {
    const days = WEEKDAYS.filter((d) => reminder.weekdays?.includes(d.value)).map((d) => d.abbr);
    return `Cada semana: ${days.join(', ')}`;
  }
  return '';
}
