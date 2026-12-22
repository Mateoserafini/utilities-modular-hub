import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Reminder, ReminderOccurrence } from '@hub/shared';
import { Button } from '../../core/components/Button';
import { ReminderCategoryTag } from './ReminderCategoryTag';
import { ReminderCheck, errorMessage } from './ReminderCheck';
import { ReminderForm } from './ReminderForm';
import { useDeleteReminder, useUpdateReminder } from './useReminders';

type Mode =
  | { kind: 'idle' }
  | { kind: 'edit'; id: string; section: string }
  | { kind: 'confirm'; id: string; section: string };

/** Estado de edición/confirmación de las filas de una vista: solo una fila a la vez. */
export function useReminderRows() {
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const update = useUpdateReminder();
  const remove = useDeleteReminder();

  const close = () => {
    setMode({ kind: 'idle' });
    update.reset();
    remove.reset();
  };
  const startEdit = (id: string, section: string) => {
    update.reset();
    remove.reset();
    setMode({ kind: 'edit', id, section });
  };
  const startConfirm = (id: string, section: string) => {
    remove.reset();
    setMode({ kind: 'confirm', id, section });
  };
  return { mode, update, remove, close, startEdit, startConfirm };
}

export type ReminderRows = ReturnType<typeof useReminderRows>;

interface Props {
  occurrence: ReminderOccurrence<Reminder>;
  /** Identifica el bloque donde se ve la fila (una sección de la Lista o un día del calendario). */
  section: string;
  rows: ReminderRows;
  meta: string;
  metaTitle?: string;
  /** Check deshabilitado (ocurrencia futura de un recordatorio que se repite). */
  checkDisabled?: boolean;
}

/** Fila de un recordatorio con check, edición y eliminación con confirmación (Lista y Calendario). */
export function ReminderRow({
  occurrence,
  section,
  rows,
  meta,
  metaTitle,
  checkDisabled = false,
}: Props) {
  const { mode, update, remove, close, startEdit, startConfirm } = rows;
  const { reminder, date, done } = occurrence;
  const isTarget = mode.kind !== 'idle' && mode.id === reminder.id && mode.section === section;
  if (mode.kind === 'edit' && isTarget) {
    return (
      <li>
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
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <ReminderCheck reminder={reminder} date={date} done={done} disabled={checkDisabled} />
      <div className="min-w-0 flex-1">
        <p
          className={`text-base font-semibold break-words ${done ? 'line-through opacity-60' : ''}`}
        >
          {reminder.title}
        </p>
        {meta && (
          <p className="text-sm text-ink-muted" title={metaTitle}>
            {meta}
          </p>
        )}
        <ReminderCategoryTag categoryId={reminder.categoryId} />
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
            onClick={() => startEdit(reminder.id, section)}
            className="grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-ink active:bg-paper-3"
          >
            <Pencil aria-hidden size={18} />
          </button>
          <button
            type="button"
            aria-label={`Eliminar ${reminder.title}`}
            onClick={() => startConfirm(reminder.id, section)}
            className="grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-danger active:bg-paper-3"
          >
            <Trash2 aria-hidden size={18} />
          </button>
        </div>
      )}
    </li>
  );
}
