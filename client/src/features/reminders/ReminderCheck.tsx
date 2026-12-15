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
}

/** Check de un toque: tacha (o destilda) una ocurrencia, o el recordatorio único. */
export function ReminderCheck({ reminder, date, done, size = 'md' }: Props) {
  const toggle = useToggleReminder();
  const recurring = reminder.recurrence !== 'none';
  const dimension = size === 'lg' ? 'size-12' : 'size-11';
  return (
    <>
      <button
        type="button"
        aria-pressed={done}
        aria-label={done ? `Desmarcar ${reminder.title}` : `Marcar ${reminder.title} como hecho`}
        disabled={toggle.isPending}
        onClick={() =>
          toggle.mutate({
            id: reminder.id,
            done,
            ...(recurring && date ? { date } : {}),
          })
        }
        className={`stock grid ${dimension} shrink-0 place-items-center rounded-full disabled:opacity-60 ${
          done ? 'stock-primary' : 'text-ink-muted'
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
