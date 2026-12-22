import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { groupOccurrencesByDay, monthGrid, weekOf } from '@hub/shared';
import { Button } from '../../../core/components/Button';
import { LoadingRegion, QueryError, Skeleton } from '../../../core/components/Skeleton';
import { SegmentedControl } from '../../../core/components/SegmentedControl';
import { useReminderRange, useReminders } from '../useReminders';
import {
  MAX_DATE,
  MIN_DATE,
  clampDate,
  monthTitle,
  shiftMonthKeepingDay,
  shiftWeekKeepingDay,
  validDate,
  weekTitle,
} from './calendarDates';
import { DayDetail } from './DayDetail';
import { MonthGrid } from './MonthGrid';
import { WeekView } from './WeekView';

type Mode = 'mes' | 'semana';
const MODE_OPTIONS = [
  { value: 'mes', label: 'Mes' },
  { value: 'semana', label: 'Semana' },
] as const;

/** Calendario de recordatorios (CU-20): la vista y el día elegido viven en `?vista=&fecha=`. */
export function ReminderCalendar({ mode }: { mode: Mode }) {
  const [params, setParams] = useSearchParams();
  const fromUrl = validDate(params.get('fecha'));
  // Sin fecha válida en la URL el día es "hoy" del server, que llega con la lista.
  const fallback = useReminders(fromUrl === null);
  const selected = fromUrl ?? fallback.data?.today ?? null;

  const days = useMemo(
    () =>
      selected ? (mode === 'mes' ? monthGrid(selected.slice(0, 7)).flat() : weekOf(selected)) : [],
    [selected, mode],
  );
  const from = days.length > 0 ? clampDate(days[0]!) : null;
  const to = days.length > 0 ? clampDate(days[days.length - 1]!) : null;
  const range = useReminderRange(from, to);
  const today = range.data?.today ?? fallback.data?.today ?? null;

  const byDay = useMemo(
    () => (range.data && from && to ? groupOccurrencesByDay(range.data.reminders, from, to) : {}),
    [range.data, from, to],
  );

  function update(changes: { vista?: Mode; fecha?: string }, replace: boolean) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('vista', changes.vista ?? mode);
        const fecha = changes.fecha ?? selected;
        if (fecha) next.set('fecha', fecha);
        return next;
      },
      { replace },
    );
  }
  const go = (fecha: string) => update({ fecha }, true);
  // Al usar el detalle, su día queda fijo: si cambia "hoy" no se pierde lo que se está escribiendo.
  const pinDay = () => {
    if (fromUrl === null && selected) go(selected);
  };

  // En el celular la semana apila 7 días y el detalle queda abajo: al tocar uno se lo trae.
  const detailRef = useRef<HTMLDivElement>(null);
  const reveal = useRef<string | null>(null);
  const openFromWeek = (fecha: string) => {
    // Desde `lg` la semana es una fila de 7 columnas y el detalle ya está a la vista.
    if (!window.matchMedia?.('(min-width: 64rem)').matches) reveal.current = fecha;
    go(fecha);
  };
  useEffect(() => {
    if (reveal.current === null || reveal.current !== selected) return;
    reveal.current = null;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    detailRef.current?.scrollIntoView?.({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  });

  const month = selected?.slice(0, 7) ?? '';
  const week = selected ? weekOf(selected) : [];
  const previousBlocked =
    selected === null || (mode === 'mes' ? month <= MIN_DATE.slice(0, 7) : week[0]! <= MIN_DATE);
  const nextBlocked =
    selected === null || (mode === 'mes' ? month >= MAX_DATE.slice(0, 7) : week[6]! >= MAX_DATE);
  const step = (delta: number) =>
    selected &&
    go(
      mode === 'mes' ? shiftMonthKeepingDay(selected, delta) : shiftWeekKeepingDay(selected, delta),
    );

  const failed = fromUrl === null ? fallback.isError : range.isError;
  const retry = () => void (fromUrl === null ? fallback.refetch() : range.refetch());
  // Con datos en pantalla, una recarga fallida solo agrega el error: no desmonta un alta a medio escribir.
  const ready = selected !== null && range.data !== undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl
          label="Escala del calendario"
          options={MODE_OPTIONS}
          value={mode}
          onChange={(vista) => vista !== mode && update({ vista }, false)}
        />
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="secondary"
            aria-label="Anterior"
            disabled={previousBlocked}
            onClick={() => step(-1)}
            className="px-3"
          >
            <ChevronLeft aria-hidden size={18} />
          </Button>
          <Button
            variant="secondary"
            aria-label="Siguiente"
            disabled={nextBlocked}
            onClick={() => step(1)}
            className="px-3"
          >
            <ChevronRight aria-hidden size={18} />
          </Button>
          <Button variant="ghost" disabled={today === null} onClick={() => today && go(today)}>
            Hoy
          </Button>
        </div>
      </div>

      {selected && (
        <h2 aria-live="polite" className="text-xl">
          {mode === 'mes' ? monthTitle(month) : weekTitle(week[0]!, week[6]!)}
        </h2>
      )}

      {failed && <QueryError message="No se pudieron cargar los recordatorios." onRetry={retry} />}
      {!failed && !ready && (
        <LoadingRegion className="card flex flex-col gap-3 p-5">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </LoadingRegion>
      )}
      {ready && (
        <>
          {mode === 'mes' ? (
            <MonthGrid
              weeks={[...Array(days.length / 7).keys()].map((i) => days.slice(i * 7, i * 7 + 7))}
              month={month}
              selected={selected}
              today={today}
              byDay={byDay}
              onSelect={go}
            />
          ) : (
            <WeekView
              days={week}
              selected={selected}
              today={today}
              byDay={byDay}
              onSelect={openFromWeek}
            />
          )}
          <div ref={detailRef} onFocusCapture={pinDay} className="scroll-mt-32">
            <DayDetail
              key={selected}
              date={selected}
              items={byDay[selected] ?? []}
              today={today}
              stale={range.isPlaceholderData}
            />
          </div>
        </>
      )}
    </div>
  );
}
