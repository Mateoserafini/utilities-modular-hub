import { ChevronDown, ChevronUp } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import {
  createReminderInputSchema,
  type CreateReminderInput,
  type Recurrence,
  type Reminder,
} from '@hub/shared';
import { Button } from '../../core/components/Button';
import { TextField } from '../../core/components/TextField';
import { FormError } from '../auth/FormError';
import { AlertPreview } from './AlertPreview';
import { useReminderCategories } from './categories/useReminderCategories';
import { NOTIFY_BEFORE_OPTIONS, RECURRENCE_OPTIONS, WEEKDAYS } from './labels';

/** `null` (Sin aviso) viaja como 'none' en el select. */
const toOption = (minutes: number | null) => (minutes === null ? 'none' : String(minutes));

interface Props {
  /** Nombre accesible del formulario ("Nuevo recordatorio" / "Editar …"). */
  title: string;
  initial?: Reminder;
  /** Fecha cargada en un alta (ej. el día elegido del calendario). */
  defaultDate?: string;
  submitLabel: string;
  /** En el alta de Recordatorios arranca en 1 línea y despliega los campos secundarios con "Más opciones". */
  compact?: boolean;
  defaultExpanded?: boolean;
  pending: boolean;
  error: string | null;
  onSubmit: (values: CreateReminderInput) => void;
  onCancel?: () => void;
}

export function ReminderForm({
  title,
  initial,
  defaultDate,
  submitLabel,
  compact = false,
  defaultExpanded = false,
  pending,
  error,
  onSubmit,
  onCancel,
}: Props) {
  const titleId = useId();
  const repeatId = useId();
  const notifyId = useId();
  const categoryFieldId = useId();
  const categories = useReminderCategories();
  const [expanded, setExpanded] = useState(!compact || defaultExpanded);
  const [text, setText] = useState(initial?.title ?? '');
  const [date, setDate] = useState(initial?.date ?? defaultDate ?? '');
  const [time, setTime] = useState(initial?.time ?? '');
  const [recurrence, setRecurrence] = useState<Recurrence>(initial?.recurrence ?? 'none');
  const [weekdays, setWeekdays] = useState<number[]>(initial?.weekdays ?? []);
  // Un recordatorio sin el dato (anterior a la fase 3) equivale al default: avisa a su hora.
  const initialNotify =
    initial?.notifyBeforeMinutes === undefined ? 0 : initial.notifyBeforeMinutes;
  const [notify, setNotify] = useState(toOption(initialNotify));
  const [notes, setNotes] = useState(initial?.notes ?? '');
  // '' = sin categoría. Solo se envía si cambia y las categorías cargaron.
  const initialCategory = initial?.categoryId ?? '';
  const [category, setCategory] = useState(initialCategory);
  const [localError, setLocalError] = useState<string | null>(null);

  function toggleDay(day: number) {
    setWeekdays((days) => (days.includes(day) ? days.filter((d) => d !== day) : [...days, day]));
  }

  // La fecha tenía un valor y quedó vacía. Mientras se retipea un tramo el campo avisa vacío,
  // así que lo que depende de ella se limpia recién al salir del campo o al guardar.
  const dateEmptied = useRef(false);

  function changeDate(value: string) {
    if (value) dateEmptied.current = false;
    else if (date) dateEmptied.current = true;
    setDate(value);
  }

  /** Hora, aviso y repetición tal como quedan: limpios si se vació la fecha. */
  function settleSchedule() {
    if (!dateEmptied.current) return { time, notify, recurrence, weekdays };
    dateEmptied.current = false;
    const cleared = {
      time: '',
      notify: toOption(0),
      recurrence: 'none' as Recurrence,
      weekdays: [] as number[],
    };
    setTime(cleared.time);
    setNotify(cleared.notify);
    setRecurrence(cleared.recurrence);
    setWeekdays(cleared.weekdays);
    return cleared;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    // Enter envía sin salir del campo de fecha.
    const schedule = settleSchedule();
    const parsed = createReminderInputSchema.safeParse({
      title: text,
      notes: notes || null,
      date: date || null,
      time: schedule.time || null,
      recurrence: schedule.recurrence,
      weekdays: schedule.recurrence === 'weekly' ? schedule.weekdays : null,
      // Solo si cambia: sin enviarlo el server conserva o aplica "A su hora".
      ...(schedule.time && schedule.notify !== toOption(initialNotify)
        ? { notifyBeforeMinutes: schedule.notify === 'none' ? null : Number(schedule.notify) }
        : {}),
      ...(categories.data && category !== initialCategory
        ? { categoryId: category || null }
        : {}),
    });
    if (!parsed.success)
      return setLocalError(parsed.error.issues[0]?.message ?? 'Datos inválidos.');
    setLocalError(null);
    onSubmit(parsed.data);
  }

  return (
    <form
      aria-label={title}
      {...(expanded ? { 'data-hide-fab': '' } : {})}
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-4 card p-4"
    >
      {compact ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex min-w-44 flex-1 flex-col gap-1.5">
            <label htmlFor={titleId} className={expanded ? 'text-sm font-medium' : 'sr-only'}>
              Título
            </label>
            <input
              id={titleId}
              placeholder="¿Qué querés recordar?"
              value={text}
              maxLength={120}
              onChange={(e) => setText(e.target.value)}
              className="field min-w-0 placeholder:text-ink-muted"
            />
          </div>
          {!expanded && (
            <Button type="submit" disabled={pending} aria-busy={pending} className="shrink-0">
              {pending ? 'Guardando…' : submitLabel}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="shrink-0 px-3"
          >
            {expanded ? (
              <>
                <ChevronUp aria-hidden size={16} />
                Menos opciones
              </>
            ) : (
              <>
                <ChevronDown aria-hidden size={16} />
                Más opciones
              </>
            )}
          </Button>
        </div>
      ) : (
        <TextField
          id={titleId}
          label="Título"
          placeholder="¿Qué querés recordar?"
          value={text}
          maxLength={120}
          onChange={(e) => setText(e.target.value)}
        />
      )}

      {expanded && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <TextField
              label="Fecha"
              type="date"
              value={date}
              onChange={(e) => changeDate(e.target.value)}
              onBlur={() => settleSchedule()}
            />
            <TextField
              label="Hora"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor={repeatId} className="text-sm font-medium">
                Se repite
              </label>
              <select
                id={repeatId}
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
              <label htmlFor={notifyId} className="text-sm font-medium">
                Aviso
              </label>
              <select
                id={notifyId}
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
          {time && notify !== 'none' && (
            <AlertPreview
              date={date}
              time={time}
              recurrence={recurrence}
              weekdays={weekdays}
              notifyBeforeMinutes={Number(notify)}
              doneAt={initial?.doneAt}
              completions={initial?.completions}
            />
          )}
          {recurrence === 'weekly' && (
            <div className="flex flex-wrap gap-0.5 sm:gap-1.5" role="group" aria-label="Días de la semana">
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
                    className={`grid size-11 cursor-pointer place-items-center rounded-full text-sm font-medium transition-colors ${
                      on ? 'bg-ink text-canvas' : 'bg-sunken text-ink-muted hover:text-ink'
                    }`}
                  >
                    {d.short}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex flex-col gap-1.5 sm:max-w-xs">
            <label htmlFor={categoryFieldId} className="text-sm font-medium">
              Categoría
            </label>
            {categories.data ? (
              <select
                id={categoryFieldId}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="field"
              >
                <option value="">Sin categoría</option>
                {categories.data.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              // Sin las categorías no se puede elegir ni afirmar cuál tiene: no se toca la guardada.
              <select id={categoryFieldId} value="" disabled className="field">
                <option value="">
                  {categories.isError ? 'No se pudieron cargar' : 'Cargando…'}
                </option>
              </select>
            )}
          </div>
          <TextField
            label="Notas (opcional)"
            value={notes}
            maxLength={1000}
            onChange={(e) => setNotes(e.target.value)}
          />
        </>
      )}

      <FormError message={localError ?? error} />

      {expanded && (
        <div className="flex gap-2">
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {pending ? 'Guardando…' : submitLabel}
          </Button>
          {onCancel && (
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancelar
            </Button>
          )}
        </div>
      )}
    </form>
  );
}
