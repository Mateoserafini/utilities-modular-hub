import { inRange } from './calendarDates';
import { DayCell, type DayItem } from './DayCell';

interface Props {
  days: string[];
  selected: string;
  today: string | null;
  byDay: Record<string, DayItem[]>;
  onSelect: (date: string) => void;
}

/** 7 columnas en Desktop y días apilados en Mobile (no es una grilla por horas). */
export function WeekView({ days, selected, today, byDay, onSelect }: Props) {
  return (
    <ul className="grid items-start gap-2 lg:grid-cols-7">
      {days.map((date) => (
        <li key={date} className="min-w-0">
          <DayCell
            variant="week"
            date={date}
            items={byDay[date] ?? []}
            selected={date === selected}
            isToday={date === today}
            disabled={!inRange(date)}
            onSelect={onSelect}
          />
        </li>
      ))}
    </ul>
  );
}
