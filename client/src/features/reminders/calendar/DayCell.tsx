import type { CalendarItem, Reminder } from '@hub/shared';
import { CategoryDot } from '../CategoryDot';
import { useReminderCategories } from '../categories/useReminderCategories';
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

interface LabelProps {
  label: string;
  done?: boolean;
  wrap?: boolean;
  /** Punto de la categoría antes del título (`color` vacío = neutro); sin `dot`, solo texto ("+N más"). */
  dot?: { color: string | undefined; onInk: boolean };
}

/** Título en la celda; el nombre accesible del botón sale solo de `aria-label`. */
function Label({ label, done, wrap, dot }: LabelProps) {
  return (
    <span aria-hidden data-label="" className="flex min-w-0 items-center gap-1.5 text-xs">
      {dot && (
        <CategoryDot
          kind="title"
          size="sm"
          color={dot.color}
          onInk={dot.onInk}
          {...(done ? { done } : {})}
        />
      )}
      <span
        className={`min-w-0 ${wrap ? 'break-words' : 'truncate'} ${done ? 'line-through' : ''}`}
      >
        {label}
      </span>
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
  const { data: categories } = useReminderCategories();
  const colorOf = ({ reminder }: DayItem) =>
    reminder.categoryId ? categories?.find((c) => c.id === reminder.categoryId)?.color : undefined;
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
            {items.slice(0, 3).map((item) => (
              <CategoryDot
                key={item.reminder.id}
                kind="cell"
                size="sm"
                color={colorOf(item)}
                done={item.done}
                onInk={selected}
              />
            ))}
          </span>
          <span aria-hidden className="hidden min-w-0 flex-col gap-0.5 sm:flex">
            {items.slice(0, 3).map((item) => (
              <Label
                key={item.reminder.id}
                label={itemLabel(item)}
                done={item.done}
                dot={{ color: colorOf(item), onInk: selected }}
              />
            ))}
            {hidden > 0 && <Label label={`+${hidden} más`} />}
          </span>
        </>
      ) : (
        <span aria-hidden className="flex min-w-0 flex-col gap-0.5">
          {items.map((item) => (
            <Label
              key={item.reminder.id}
              label={itemLabel(item)}
              done={item.done}
              wrap
              dot={{ color: colorOf(item), onInk: selected }}
            />
          ))}
        </span>
      )}
    </button>
  );
}
