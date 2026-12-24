import { Check, Flame } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { classifyReminders, type Habit, type Reminder, type ReminderOccurrence } from '@hub/shared';
import { HabitIcon } from '../../core/components/HabitIcon';
import { LoadingRegion, Skeleton } from '../../core/components/Skeleton';
import { inkClass } from '../../core/utils/color';
import { FormError } from '../auth/FormError';
import { useHabits, useToggleHabit } from '../habits/useHabits';
import { recurrenceLabel, relativeDate } from '../reminders/labels';
import { ReminderCategoryTag } from '../reminders/ReminderCategoryTag';
import { ReminderCheck, errorMessage } from '../reminders/ReminderCheck';
import { useReminders } from '../reminders/useReminders';
import { quietLink } from './quietLink';
import { RetryAlert } from './RetryAlert';

type Occurrence = ReminderOccurrence<Reminder>;

const rows = 'flex flex-col divide-y divide-dashed';
// El error del check es un <div> hermano: va debajo de la fila, no entre el check y el título.
const row = 'flex flex-wrap items-center gap-4 py-3 [&>div]:order-last';
const titleClass = (done: boolean) =>
  `text-base leading-snug font-semibold wrap-anywhere ${done ? 'text-ink-muted line-through' : ''}`;
const metaClass = 'flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted';

const occurrenceKey = ({ reminder, date }: Occurrence) => `${reminder.id}:${date}`;

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function ReminderItem({ occurrence, meta }: { occurrence: Occurrence; meta: string }) {
  const { reminder, date, done } = occurrence;
  return (
    <li className={row}>
      <ReminderCheck reminder={reminder} date={date} done={done} size="lg" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={titleClass(done)}>{reminder.title}</span>
        <span className={metaClass}>
          <span className="tabular-nums">{meta}</span>
          <ReminderCategoryTag categoryId={reminder.categoryId} />
        </span>
      </span>
    </li>
  );
}

function HabitItem({ habit }: { habit: Habit }) {
  const toggle = useToggleHabit();
  return (
    <li className={row}>
      <button
        type="button"
        aria-pressed={habit.doneToday}
        aria-label={
          habit.doneToday ? `Desmarcar ${habit.name} de hoy` : `Marcar ${habit.name} como hecho hoy`
        }
        disabled={toggle.isPending}
        onClick={() => toggle.mutate({ id: habit.id })}
        className={`grid size-12 shrink-0 cursor-pointer place-items-center rounded-full disabled:cursor-not-allowed disabled:opacity-60 ${
          habit.doneToday ? `stock-pressed ${inkClass(habit.color)}` : 'stock text-ink'
        }`}
        style={
          habit.doneToday
            ? {
                background: `var(--grain), ${habit.color}`,
                boxShadow: `0 var(--edge) 0 0 color-mix(in oklab, ${habit.color} 70%, black)`,
              }
            : {
                boxShadow: `inset 0 0 0 2px ${habit.color}, 0 var(--edge) 0 0 var(--color-edge)`,
              }
        }
      >
        {habit.doneToday ? (
          <Check aria-hidden size={22} strokeWidth={3} />
        ) : (
          <HabitIcon icon={habit.icon} size={20} />
        )}
      </button>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={titleClass(habit.doneToday)}>{habit.name}</span>
        <span className={metaClass}>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Flame aria-hidden size={14} />
            <span>Hábito ·</span>
            <span>{`Racha: ${habit.currentStreak} ${habit.currentStreak === 1 ? 'día' : 'días'}`}</span>
          </span>
        </span>
      </span>
      {toggle.error && (
        <div className="basis-full">
          <FormError message={errorMessage(toggle.error)} />
        </div>
      )}
    </li>
  );
}

/**
 * Los vencidos que ya se vieron y se tacharon acá: `classifyReminders` deja de listarlos, pero en
 * Hoy quedan en su lugar, tachados, mientras la pantalla siga abierta.
 */
function useOverdue(overdue: Occurrence[], reminders: Reminder[]) {
  const [seen, setSeen] = useState<ReadonlyMap<string, Occurrence>>(new Map());
  const fresh = overdue.filter((o) => !seen.has(occurrenceKey(o)));
  if (fresh.length > 0) {
    setSeen(new Map([...seen, ...fresh.map((o) => [occurrenceKey(o), o] as const)]));
  }
  const checked = [...seen.values()].flatMap(({ reminder: { id }, date }) => {
    const reminder = reminders.find((r) => r.id === id);
    if (!reminder) return [];
    const done =
      reminder.recurrence === 'none'
        ? reminder.doneAt !== null
        : reminder.completions.includes(date!);
    return done ? [{ reminder, date, done }] : [];
  });
  return [...overdue, ...checked].sort(
    (a, b) =>
      a.date!.localeCompare(b.date!) ||
      (a.reminder.time ?? '').localeCompare(b.reminder.time ?? ''),
  );
}

/** Una sola lista con lo de hoy: vencidos, recordatorios por hora y hábitos que tocan. */
export function TodayCard({
  habits: habitsOn,
  reminders: remindersOn,
}: {
  habits: boolean;
  reminders: boolean;
}) {
  const habits = useHabits();
  const reminders = useReminders(remindersOn);
  const lateId = useId();

  const reminderData = remindersOn ? reminders.data : undefined;
  const sections = reminderData
    ? classifyReminders(reminderData.reminders, reminderData.today)
    : null;
  const late = useOverdue(sections?.overdue ?? [], reminderData?.reminders ?? []);
  const pendingLate = sections?.overdue.length ?? 0;
  const dated = sections?.today ?? [];
  const today = [...dated.filter((o) => o.reminder.time), ...dated.filter((o) => !o.reminder.time)];
  // Solo los que tocan hoy (el último día de la matriz es "hoy" del usuario).
  const due = habitsOn ? (habits.data?.filter((h) => h.week.at(-1)?.target ?? true) ?? []) : [];

  const sources = [
    { on: remindersOn, query: reminders, name: 'los recordatorios' },
    { on: habitsOn, query: habits, name: 'los hábitos' },
  ].filter((s) => s.on && !s.query.data);
  const ready = sources.length === 0;
  const loading = sources.filter((s) => !s.query.isError);
  const total = late.length + today.length + due.length;
  const done =
    late.filter((o) => o.done).length +
    today.filter((o) => o.done).length +
    due.filter((h) => h.doneToday).length;

  return (
    <section aria-label="Hoy" className="card flex min-w-0 flex-col gap-3 p-5 sm:p-7">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-2xl">Hoy</h2>
        <p aria-live="polite" className="text-sm text-ink-muted tabular-nums">
          {ready && total > 0 ? `${done} de ${total} hechos` : ''}
        </p>
      </div>

      {sources
        .filter((s) => s.query.isError)
        .map((s) => (
          <RetryAlert
            key={s.name}
            message={`No se pudieron cargar ${s.name}.`}
            onRetry={() => void s.query.refetch()}
          />
        ))}

      {late.length > 0 && (
        <div className="rounded-stock bg-danger-soft px-3 pt-2 pb-1">
          <h3 id={lateId} className="text-base text-danger">
            {pendingLate > 0 ? (
              <Link
                to="/reminders"
                className="inline-flex min-h-11 items-center underline decoration-1 underline-offset-4 hover:decoration-2"
              >
                {`${pendingLate} ${pendingLate === 1 ? 'vencido' : 'vencidos'}`}
              </Link>
            ) : (
              <span className="inline-flex min-h-11 items-center">Vencidos</span>
            )}
          </h3>
          <ul aria-labelledby={lateId} className={`${rows} divide-danger/35`}>
            {late.map((o) => (
              <ReminderItem
                key={occurrenceKey(o)}
                occurrence={o}
                meta={[
                  capitalize(relativeDate(o.date!, reminderData!.today)),
                  recurrenceLabel(o.reminder),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            ))}
          </ul>
        </div>
      )}

      {today.length + due.length > 0 && (
        <ul className={`${rows} divide-line px-3`}>
          {today.map((o) => (
            <ReminderItem
              key={occurrenceKey(o)}
              occurrence={o}
              meta={o.reminder.time ?? (recurrenceLabel(o.reminder) || 'Hoy')}
            />
          ))}
          {due.map((h) => (
            <HabitItem key={h.id} habit={h} />
          ))}
        </ul>
      )}

      {loading.length > 0 && (
        <LoadingRegion className="flex flex-col gap-3">
          {loading.flatMap((s) =>
            [1, 2].map((n) => <Skeleton key={`${s.name}${n}`} className="h-13 w-full" />),
          )}
        </LoadingRegion>
      )}

      {ready && total === 0 && (
        <div className="flex flex-col items-start gap-3 py-2">
          <p className="text-base text-ink-muted">
            Hoy no tenés nada anotado. Lo que sumes aparece acá.
          </p>
          <div className="flex flex-wrap gap-3">
            {remindersOn && (
              <Link
                to="/reminders"
                className="stock inline-flex min-h-12 items-center px-5 text-sm font-semibold"
              >
                Crear un recordatorio
              </Link>
            )}
            {habitsOn && (
              <Link
                to="/habits"
                className="stock inline-flex min-h-12 items-center px-5 text-sm font-semibold"
              >
                Crear un hábito
              </Link>
            )}
          </div>
        </div>
      )}

      {total > 0 && (
        <div className="flex flex-wrap gap-x-4">
          {remindersOn && (
            <Link to="/reminders" className={quietLink}>
              {reminders.data?.reminders.length === 0
                ? 'Crear un recordatorio'
                : 'Ver recordatorios'}
            </Link>
          )}
          {habitsOn && (
            <Link to="/habits" className={quietLink}>
              {habits.data?.length === 0 ? 'Crear un hábito' : 'Ver hábitos'}
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
