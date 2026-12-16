import { useState, type FormEvent } from 'react';
import {
  createReminderInputSchema,
  type CreateReminderInput,
  type Recurrence,
  type Reminder,
} from '@hub/shared';
import { Button } from '../../core/components/Button';
import { TextField } from '../../core/components/TextField';
import { FormError } from '../auth/FormError';
import { NOTIFY_BEFORE_OPTIONS, RECURRENCE_OPTIONS, WEEKDAYS } from './labels';

/** `null` (Sin aviso) viaja como 'none' en el select. */
const toOption = (minutes: number | null) => (minutes === null ? 'none' : String(minutes));

interface Props {
  /** Nombre accesible del formulario ("Nuevo recordatorio" / "Editar …"). */
  title: string;
  initial?: Reminder;
  submitLabel: string;
  pending: boolean;
  error: string | null;
  onSubmit: (values: CreateReminderInput) => void;
  onCancel?: () => void;
}

export function ReminderForm({
  title,
  initial,
  submitLabel,
  pending,
  error,
  onSubmit,
  onCancel,
}: Props) {
  const [text, setText] = useState(initial?.title ?? '');
  const [date, setDate] = useState(initial?.date ?? '');
  const [time, setTime] = useState(initial?.time ?? '');
  const [recurrence, setRecurrence] = useState<Recurrence>(initial?.recurrence ?? 'none');
  const [weekdays, setWeekdays] = useState<number[]>(initial?.weekdays ?? []);
  // Un recordatorio sin el dato (anterior a la fase 3) equivale al default: avisa a su hora.
  const initialNotify =
    initial?.notifyBeforeMinutes === undefined ? 0 : initial.notifyBeforeMinutes;
  const [notify, setNotify] = useState(toOption(initialNotify));
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [localError, setLocalError] = useState<string | null>(null);

  function toggleDay(day: number) {
    setWeekdays((days) => (days.includes(day) ? days.filter((d) => d !== day) : [...days, day]));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = createReminderInputSchema.safeParse({
      title: text,
      notes: notes || null,
      date: date || null,
      time: time || null,
      recurrence,
      weekdays: recurrence === 'weekly' ? weekdays : null,
      // Solo si cambia: sin enviarlo el server conserva o aplica "A su hora".
      ...(time && notify !== toOption(initialNotify)
        ? { notifyBeforeMinutes: notify === 'none' ? null : Number(notify) }
        : {}),
    });
    if (!parsed.success)
      return setLocalError(parsed.error.issues[0]?.message ?? 'Datos inválidos.');
    setLocalError(null);
    onSubmit(parsed.data);
  }

  return (
    <form aria-label={title} onSubmit={submit} noValidate className="flex flex-col gap-4 card p-4">
      <TextField
        label="Título"
        placeholder="¿Qué querés recordar?"
        value={text}
        maxLength={120}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField
          label="Fecha"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <TextField
          label="Hora"
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${title}-repeat`} className="text-sm font-medium">
            Se repite
          </label>
          <select
            id={`${title}-repeat`}
            value={recurrence}
            onChange={(e) => setRecurrence(e.target.value as Recurrence)}
            className="field"
          >
            {RECURRENCE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {time && (
        <div className="flex flex-col gap-1.5 sm:max-w-xs">
          <label htmlFor={`${title}-notify`} className="text-sm font-medium">
            Aviso
          </label>
          <select
            id={`${title}-notify`}
            value={notify}
            onChange={(e) => setNotify(e.target.value)}
            className="field"
          >
            {NOTIFY_BEFORE_OPTIONS.map((o) => (
              <option key={o.value} value={toOption(o.value)}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      )}
      {recurrence === 'weekly' && (
        <div className="flex gap-1.5" role="group" aria-label="Días de la semana">
          {WEEKDAYS.map((d) => {
            const on = weekdays.includes(d.value);
            return (
              <button
                key={d.value}
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-label={d.label}
                onClick={() => toggleDay(d.value)}
                className={`grid size-10 place-items-center rounded-full text-sm font-medium transition-colors ${
                  on ? 'bg-ink text-canvas' : 'bg-sunken text-ink-muted hover:text-ink'
                }`}
              >
                {d.short}
              </button>
            );
          })}
        </div>
      )}
      <TextField
        label="Notas (opcional)"
        value={notes}
        maxLength={1000}
        onChange={(e) => setNotes(e.target.value)}
      />
      <FormError message={localError ?? error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  );
}
