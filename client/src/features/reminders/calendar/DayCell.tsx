import type { CalendarItem, Reminder } from '@hub/shared';
import { WEEKDAYS } from '../labels';
import { dayLabel } from './calendarDates';

export type DayItem = CalendarItem<Reminder>;

interface Props {
  date: string;
  items: DayItem[];
  selected: boolean;
  isToday: boolean;
  /** Día de un mes vecino (solo en la vista Mes). */
  muted?: boolean;
  disabled: boolean;
  onSelect: (date: string) => void;
  variant: 'month' | 'week';
}

const itemLabel = ({ reminder }: DayItem) =>
  reminder.time ? `${reminder.time} ${reminder.title}` : reminder.title;

/** Título en la celda; el nombre accesible del botón sale solo de `aria-label`. */
function Label({ label, done, wrap }: { label: string; done?: boolean; wrap?: boolean }) {
  return (
    <span
      aria-hidden
      data-label=""
      className={`block text-xs ${wrap ? 'break-words' : 'truncate'} ${done ? 'line-through' : ''}`}
    >
      {label}
    </span>
  );
}

/** Un día del calendario: botón con la fecha completa y la cantidad como nombre. */
export function DayCell({
  date,
  items,
  selected,
  isToday,
  muted = false,
  disabled,
  onSelect,
  variant,
}: Props) {
  const weekday = WEEKDAYS.find((d) => d.value === new Date(`${date}T12:00:00Z`).getUTCDay());
  const number = Number(date.slice(8));
  const tone = selected
    ? 'border-ink bg-ink text-canvas'
    : `border-line bg-surface hover:bg-sunken ${muted ? 'text-ink-muted' : 'text-ink'}`;
  const hidden = items.length > 3 ? items.length - 3 : 0;
  return (
    <button
      type="button"
      aria-label={dayLabel(date, items.length)}
      aria-pressed={selected}
      {...(isToday ? { 'aria-current': 'date' as const } : {})}
      disabled={disabled}
      onClick={() => onSelect(date)}
      className={`flex w-full min-w-0 cursor-pointer flex-col gap-1 rounded-input border text-left disabled:cursor-not-allowed disabled:opacity-40 ${tone} ${
        variant === 'month'
          ? 'min-h-14 items-center p-1 sm:min-h-24 sm:items-stretch sm:p-1.5'
          : 'min-h-11 p-3'
      }`}
    >
      <span aria-hidden className="flex items-center gap-1.5 text-sm font-semibold tabular-nums">
        {variant === 'week' && <span>{weekday?.short}</span>}
        <span
          className={`inline-grid min-w-6 place-items-center rounded-full px-1 ${isToday ? 'ring-2 ring-current' : ''}`}
        >
          {number}
        </span>
      </span>
      {variant === 'month' ? (
        <>
          <span aria-hidden className="flex gap-1 sm:hidden">
            {items.slice(0, 3).map(({ reminder, done }) => (
              <span
                key={reminder.id}
                data-dot=""
                className={`size-2 rounded-full ${done ? 'border-2 border-current' : 'bg-current'}`}
              />
            ))}
          </span>
          <span aria-hidden className="hidden min-w-0 flex-col gap-0.5 sm:flex">
            {items.slice(0, 3).map((item) => (
              <Label key={item.reminder.id} label={itemLabel(item)} done={item.done} />
            ))}
            {hidden > 0 && <Label label={`+${hidden} más`} />}
          </span>
        </>
      ) : (
        <span aria-hidden className="flex min-w-0 flex-col gap-0.5">
          {items.map((item) => (
            <Label key={item.reminder.id} label={itemLabel(item)} done={item.done} wrap />
          ))}
        </span>
      )}
    </button>
  );
}
