import { Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '../../../core/components/Button';
import { FormError } from '../../auth/FormError';
import { recurrenceLabel } from '../labels';
import { errorMessage } from '../ReminderCheck';
import { ReminderForm } from '../ReminderForm';
import { ReminderRow, useReminderRows } from '../ReminderRow';
import { useCreateReminder } from '../useReminders';
import { capitalize, fullDate } from './calendarDates';
import type { DayItem } from './DayCell';

interface Props {
  date: string;
  items: DayItem[];
  /** "Hoy" del server: un check futuro de un recordatorio que se repite no se puede tachar. */
  today: string | null;
  /** Todavía se ven las marcas del rango anterior: no se puede tachar hasta que llegue el nuevo. */
  stale: boolean;
}

/** Detalle del día elegido: sus recordatorios con las acciones de la Lista y el alta con la fecha cargada. */
export function DayDetail({ date, items, today, stale }: Props) {
  const headingId = useId();
  const rows = useReminderRows();
  const create = useCreateReminder();
  const [adding, setAdding] = useState(false);

  return (
    <section aria-labelledby={headingId} className="card flex flex-col gap-2 p-5">
      <h3 id={headingId} className="text-lg">
        {capitalize(fullDate(date))}
      </h3>
      {items.length === 0 ? (
        <p className="py-2 text-base text-ink-muted">No hay nada para este día.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-dashed divide-line">
          {items.map((item) => (
            <ReminderRow
              key={item.reminder.id}
              occurrence={item}
              section={date}
              rows={rows}
              meta={[item.reminder.time ?? '', recurrenceLabel(item.reminder)]
                .filter(Boolean)
                .join(' · ')}
              checkDisabled={
                item.reminder.recurrence !== 'none' &&
                (stale || today === null || item.date > today)
              }
            />
          ))}
        </ul>
      )}
      {rows.remove.error && <FormError message={errorMessage(rows.remove.error)} />}
      {adding ? (
        <ReminderForm
          title="Nuevo recordatorio"
          submitLabel="Agregar"
          defaultDate={date}
          pending={create.isPending}
          error={errorMessage(create.error)}
          onCancel={() => {
            create.reset();
            setAdding(false);
          }}
          onSubmit={(input) =>
            create.mutate(input, {
              onSuccess: () => {
                create.reset();
                setAdding(false);
              },
            })
          }
        />
      ) : (
        <Button variant="secondary" className="self-start" onClick={() => setAdding(true)}>
          <Plus aria-hidden size={18} />
          Agregar para este día
        </Button>
      )}
    </section>
  );
}
