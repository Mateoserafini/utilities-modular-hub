import { Check } from 'lucide-react';
import type { Reminder } from '@hub/shared';
import { ApiRequestError } from '../../core/api/http';
import { FormError } from '../auth/FormError';
import { useToggleReminder } from './useReminders';

export const errorMessage = (err: unknown) =>
  err instanceof ApiRequestError ? err.message : err ? 'No se pudo guardar.' : null;

interface Props {
  reminder: Reminder;
  /** Fecha de la ocurrencia; `null` en un recordatorio que no se repite. */
  date: string | null;
  done: boolean;
  size?: 'md' | 'lg';
  /** Una ocurrencia futura de un recordatorio que se repite todavía no se puede tachar. */
  disabled?: boolean;
}

/** Check de un toque: tacha (o destilda) una ocurrencia, o el recordatorio único. */
export function ReminderCheck({ reminder, date, done, size = 'md', disabled = false }: Props) {
  const toggle = useToggleReminder(reminder.id);
  const recurring = reminder.recurrence !== 'none';
  const dimension = size === 'lg' ? 'size-12' : 'size-11';
  return (
    <>
      <button
        type="button"
        aria-pressed={done}
        aria-label={done ? `Desmarcar ${reminder.title}` : `Marcar ${reminder.title} como hecho`}
        disabled={disabled || toggle.isPending}
        onClick={() =>
          toggle.mutate({
            id: reminder.id,
            done,
            ...(recurring && date ? { date } : {}),
          })
        }
        className={`grid ${dimension} shrink-0 cursor-pointer place-items-center rounded-full disabled:cursor-not-allowed disabled:opacity-60 ${
          done ? 'stock-primary' : 'stock border border-ink-muted/70 text-ink-muted'
        }`}
      >
        {done && <Check aria-hidden size={20} strokeWidth={3} />}
      </button>
      {toggle.error && (
        <div className="basis-full">
          <FormError message={errorMessage(toggle.error)} />
        </div>
      )}
    </>
  );
}
