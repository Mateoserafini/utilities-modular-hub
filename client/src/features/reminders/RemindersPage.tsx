import { useEffect, useRef, useState } from 'react';
import { Tags } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { classifyReminders, type Reminder, type ReminderOccurrence } from '@hub/shared';
import { PageHeader } from '../../core/components/PageHeader';
import { SegmentedControl } from '../../core/components/SegmentedControl';
import { LoadingRegion, QueryError, Skeleton } from '../../core/components/Skeleton';
import { FormError } from '../auth/FormError';
import { absoluteDate, recurrenceLabel, relativeDate } from './labels';
import { ReminderCalendar } from './calendar/ReminderCalendar';
import { errorMessage } from './ReminderCheck';
import { ReminderForm } from './ReminderForm';
import { ReminderRow, useReminderRows } from './ReminderRow';
import { useCreateReminder, useReminders } from './useReminders';

type View = 'lista' | 'calendario';
const VIEW_OPTIONS = [
  { value: 'lista', label: 'Lista' },
  { value: 'calendario', label: 'Calendario' },
] as const;

function metaOf(occurrence: ReminderOccurrence<Reminder>, today: string): string {
  const { reminder, date } = occurrence;
  return [date ? relativeDate(date, today) : '', reminder.time ?? '', recurrenceLabel(reminder)]
    .filter(Boolean)
    .join(' · ');
}

export function RemindersPage() {
  const [params, setParams] = useSearchParams();
  const vista = params.get('vista');
  const calendarMode = vista === 'mes' || vista === 'semana' ? vista : null;
  const { data, isPending, isError, refetch } = useReminders(calendarMode === null);
  const [expandCreate, setExpandCreate] = useState(() => params.get('nuevo') === '1');
  const rows = useReminderRows();
  const { remove } = rows;
  const [formKey, setFormKey] = useState(0);
  const create = useCreateReminder();
  // Si la página ya se montó con el alta abierta, no hace falta volver a montar el formulario.
  const openedOnMount = useRef(expandCreate);

  useEffect(() => {
    if (!params.has('nuevo')) return;
    if (params.get('nuevo') === '1') {
      setExpandCreate(true);
      if (openedOnMount.current) openedOnMount.current = false;
      else setFormKey((k) => k + 1);
    }
    // Solo se quita `nuevo`: `vista` y `fecha` del calendario se conservan.
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('nuevo');
        return next;
      },
      { replace: true },
    );
  }, [params, setParams]);

  function changeView(view: View) {
    if ((view === 'calendario') === (calendarMode !== null)) return;
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (view === 'calendario') next.set('vista', 'mes');
      else {
        next.delete('vista');
        next.delete('fecha');
      }
      return next;
    });
  }

  // Con una fila abierta no se reclasifica: cambiar de sección borraría lo que se está escribiendo.
  const [today, setToday] = useState(data?.today);
  if (data && rows.mode.kind === 'idle' && today !== data.today) setToday(data.today);
  const sections = data ? classifyReminders(data.reminders, today ?? data.today) : null;
  const allEmpty =
    sections !== null &&
    sections.overdue.length +
      sections.today.length +
      sections.upcoming.length +
      sections.undated.length ===
      0;

  function renderRow(occurrence: ReminderOccurrence<Reminder>, today: string, section: string) {
    const { date } = occurrence;
    return (
      <ReminderRow
        key={occurrence.reminder.id}
        occurrence={occurrence}
        section={section}
        rows={rows}
        meta={metaOf(occurrence, today)}
        {...(date ? { metaTitle: absoluteDate(date) } : {})}
      />
    );
  }

  function renderSection(
    name: string,
    items: ReminderOccurrence<Reminder>[],
    today: string,
    empty?: string,
  ) {
    if (items.length === 0 && !empty) return null;
    const isOverdue = name === 'Vencidos';
    return (
      <section key={name} aria-label={name} className="card flex flex-col gap-1 p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className={`text-lg ${isOverdue ? 'text-danger' : ''}`}>{name}</h2>
          {isOverdue && items.length > 0 && (
            <span className="rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-semibold text-danger tabular-nums">
              {items.length}
            </span>
          )}
        </div>
        {items.length === 0 ? (
          <p className="py-2 text-base text-ink-muted">{empty}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-dashed divide-line">
            {items.map((item) => renderRow(item, today, name))}
          </ul>
        )}
      </section>
    );
  }

  return (
    <>
      <PageHeader title="Recordatorios">
        Anotá lo que no querés olvidar, con fecha o sin ella.
      </PageHeader>
      <div className="flex max-w-4xl flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            label="Vista"
            options={VIEW_OPTIONS}
            value={calendarMode ? 'calendario' : 'lista'}
            onChange={changeView}
            className="self-start"
          />
          <Link
            to="/reminders/categories"
            className="stock inline-flex h-12 shrink-0 items-center gap-2 px-3.5 text-sm font-semibold sm:px-4"
          >
            <Tags aria-hidden size={18} className="hidden sm:block" />
            Categorías
          </Link>
        </div>
        {calendarMode ? (
          <ReminderCalendar mode={calendarMode} />
        ) : (
          <>
            <ReminderForm
              key={formKey}
              title="Nuevo recordatorio"
              submitLabel="Agregar"
              compact
              defaultExpanded={expandCreate}
              pending={create.isPending}
              error={errorMessage(create.error)}
              onSubmit={(input) =>
                create.mutate(input, {
                  onSuccess: () => {
                    create.reset();
                    setExpandCreate(false);
                    setFormKey((k) => k + 1);
                  },
                })
              }
            />

            {isPending && (
              <LoadingRegion className="card flex flex-col gap-3 p-5">
                <Skeleton className="h-11 w-full" />
                <Skeleton className="h-11 w-full" />
              </LoadingRegion>
            )}
            {isError && (
              <QueryError
                message="No se pudieron cargar los recordatorios."
                onRetry={() => void refetch()}
              />
            )}
            {data && data.reminders.length === 0 && (
              <p className="text-sm text-ink-muted">
                Todavía no anotaste nada. Agregá tu primer recordatorio arriba.
              </p>
            )}
            {data && data.reminders.length > 0 && allEmpty && (
              <p className="text-sm text-ink-muted">No tenés nada pendiente.</p>
            )}
            {data && sections && data.reminders.length > 0 && !allEmpty && (
              <>
                {renderSection('Vencidos', sections.overdue, data.today)}
                {renderSection('Hoy', sections.today, data.today, 'No tenés nada para hoy.')}
                {renderSection('Próximos', sections.upcoming, data.today)}
                {renderSection('Sin fecha', sections.undated, data.today)}
              </>
            )}
            {remove.error && <FormError message={errorMessage(remove.error)} />}
          </>
        )}
      </div>
    </>
  );
}
