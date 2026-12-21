import { Pencil, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { classifyReminders, type Reminder, type ReminderOccurrence } from '@hub/shared';
import { Button } from '../../core/components/Button';
import { PageHeader } from '../../core/components/PageHeader';
import { LoadingRegion, QueryError, Skeleton } from '../../core/components/Skeleton';
import { FormError } from '../auth/FormError';
import { absoluteDate, recurrenceLabel, relativeDate } from './labels';
import { ReminderCheck, errorMessage } from './ReminderCheck';
import { ReminderForm } from './ReminderForm';
import {
  useCreateReminder,
  useDeleteReminder,
  useReminders,
  useUpdateReminder,
} from './useReminders';

type Mode =
  | { kind: 'idle' }
  | { kind: 'edit'; id: string; section: string }
  | { kind: 'confirm'; id: string; section: string };

function metaOf(occurrence: ReminderOccurrence<Reminder>, today: string): string {
  const { reminder, date } = occurrence;
  return [date ? relativeDate(date, today) : '', reminder.time ?? '', recurrenceLabel(reminder)]
    .filter(Boolean)
    .join(' · ');
}

export function RemindersPage() {
  const { data, isPending, isError, refetch } = useReminders();
  const [params, setParams] = useSearchParams();
  const [expandCreate, setExpandCreate] = useState(() => params.get('nuevo') === '1');
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const [formKey, setFormKey] = useState(0);
  const create = useCreateReminder();
  const update = useUpdateReminder();
  const remove = useDeleteReminder();

  useEffect(() => {
    if (!params.has('nuevo')) return;
    if (params.get('nuevo') === '1') {
      setExpandCreate(true);
      setFormKey((k) => k + 1);
    }
    setParams({}, { replace: true });
  }, [params, setParams]);

  const sections = data ? classifyReminders(data.reminders, data.today) : null;
  const allEmpty =
    sections !== null &&
    sections.overdue.length +
      sections.today.length +
      sections.upcoming.length +
      sections.undated.length ===
      0;

  const close = () => {
    setMode({ kind: 'idle' });
    update.reset();
    remove.reset();
  };

  function renderRow(occurrence: ReminderOccurrence<Reminder>, today: string, section: string) {
    const { reminder, date, done } = occurrence;
    const isTarget = mode.kind !== 'idle' && mode.id === reminder.id && mode.section === section;
    if (mode.kind === 'edit' && isTarget) {
      return (
        <li key={reminder.id}>
          <ReminderForm
            title={`Editar ${reminder.title}`}
            initial={reminder}
            submitLabel="Guardar"
            pending={update.isPending}
            error={errorMessage(update.error)}
            onCancel={close}
            onSubmit={(input) => update.mutate({ id: reminder.id, input }, { onSuccess: close })}
          />
        </li>
      );
    }
    const meta = metaOf(occurrence, today);
    return (
      <li key={reminder.id} className="flex flex-wrap items-center gap-3 py-3">
        <ReminderCheck reminder={reminder} date={date} done={done} />
        <div className="min-w-0 flex-1">
          <p
            className={`text-base font-semibold break-words ${done ? 'line-through opacity-60' : ''}`}
          >
            {reminder.title}
          </p>
          {meta && (
            <p className="text-sm text-ink-muted" title={date ? absoluteDate(date) : undefined}>
              {meta}
            </p>
          )}
          {reminder.notes && <p className="text-sm break-words text-ink-muted">{reminder.notes}</p>}
        </div>
        {mode.kind === 'confirm' && isTarget ? (
          <div className="flex flex-wrap items-center justify-end gap-2 sm:shrink-0">
            <Button variant="ghost" onClick={close}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              disabled={remove.isPending}
              onClick={() => remove.mutate(reminder.id, { onSuccess: close })}
            >
              Confirmar
            </Button>
          </div>
        ) : (
          <div className="-mr-2 flex shrink-0 items-center">
            <button
              type="button"
              aria-label={`Editar ${reminder.title}`}
              onClick={() => {
                update.reset();
                remove.reset();
                setMode({ kind: 'edit', id: reminder.id, section });
              }}
              className="grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-ink active:bg-paper-3"
            >
              <Pencil aria-hidden size={18} />
            </button>
            <button
              type="button"
              aria-label={`Eliminar ${reminder.title}`}
              onClick={() => {
                remove.reset();
                setMode({ kind: 'confirm', id: reminder.id, section });
              }}
              className="grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-danger active:bg-paper-3"
            >
              <Trash2 aria-hidden size={18} />
            </button>
          </div>
        )}
      </li>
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
      </div>
    </>
  );
}
