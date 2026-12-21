import { WEEKDAYS } from '../labels';
import { inRange } from './calendarDates';
import { DayCell, type DayItem } from './DayCell';

interface Props {
  /** Semanas completas de lunes a domingo (`monthGrid`). */
  weeks: string[][];
  month: string;
  selected: string;
  today: string | null;
  byDay: Record<string, DayItem[]>;
  onSelect: (date: string) => void;
}

export function MonthGrid({ weeks, month, selected, today, byDay, onSelect }: Props) {
  return (
    <div className="flex flex-col gap-1">
      <div
        aria-hidden
        className="grid grid-cols-7 gap-1 text-center text-sm font-semibold text-ink-muted"
      >
        {WEEKDAYS.map((d) => (
          <span key={d.value}>{d.short}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {weeks.flat().map((date) => (
          <DayCell
            key={date}
            variant="month"
            date={date}
            items={byDay[date] ?? []}
            selected={date === selected}
            isToday={date === today}
            muted={date.slice(0, 7) !== month}
            disabled={!inRange(date)}
            onSelect={onSelect}
          />
        ))}
      </div>
    </div>
  );
}
