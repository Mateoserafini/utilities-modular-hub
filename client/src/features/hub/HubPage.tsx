import { Check, ChevronRight, Flame, Plus, Scale, Users } from 'lucide-react';
import { Link } from 'react-router';
import { classifyReminders, type Habit, type ModuleKey } from '@hub/shared';
import { useAuth } from '../../app/auth/useAuth';
import { useToday } from '../../app/useToday';
import { Button } from '../../core/components/Button';
import { HabitIcon } from '../../core/components/HabitIcon';
import { PageHeader } from '../../core/components/PageHeader';
import { LoadingRegion, QueryError, Skeleton } from '../../core/components/Skeleton';
import { inkClass } from '../../core/utils/color';
import { formatMoney, formatMonth } from '../../core/utils/money';
import { FormError } from '../auth/FormError';
import { useHabits, useToggleHabit } from '../habits/useHabits';
import { ReminderCategoryTag } from '../reminders/ReminderCategoryTag';
import { ReminderCheck, errorMessage } from '../reminders/ReminderCheck';
import { useReminders } from '../reminders/useReminders';
import { useMe, useModuleEnabled } from '../profile/useMe';
import { useMonthlyReport } from '../expenses/report/useMonthlyReport';

const quietLinkBase =
  'inline-flex min-h-12 items-center px-1 text-sm font-semibold underline decoration-1 underline-offset-4 hover:decoration-2';
const quietLink = `${quietLinkBase} text-link`;
const dangerLink = `${quietLinkBase} text-danger`;

/** La firma del Hub: el mes en una hoja pera rasgada, con el balance a tamaño display. */
function MonthSheet({ month }: { month: string }) {
  const { data, isError, refetch } = useMonthlyReport(month);
  const negative = data?.balance.startsWith('-');
  const balanceText = data
    ? negative
      ? `−${formatMoney(data.balance.slice(1), data.currency)}`
      : formatMoney(data.balance, data.currency)
    : '';
  return (
    <section aria-label="Gastos del mes" className="flex min-w-0 flex-col gap-5">
      <div className="pear-sheet px-6 pt-6 sm:px-8 sm:pt-7">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg">Gastos</h2>
          <p className="text-sm">{formatMonth(month)}</p>
        </div>
        {data ? (
          <>
            <p className="mt-6 text-sm">Balance</p>
            <p
              title={balanceText}
              className="text-[clamp(1.75rem,7vw,3.6rem)] leading-none font-semibold tracking-[-0.035em] tabular-nums wrap-anywhere"
            >
              {balanceText}
            </p>
            <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-dashed border-[color:var(--color-accent-strong)] pt-4 pb-2">
              <div className="min-w-0">
                <dt className="text-sm">Ingresos</dt>
                <dd
                  title={formatMoney(data.income, data.currency)}
                  className="text-lg font-semibold tabular-nums wrap-anywhere"
                >
                  {formatMoney(data.income, data.currency)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-sm">Gastos</dt>
                <dd
                  title={formatMoney(data.expense, data.currency)}
                  className="text-lg font-semibold tabular-nums wrap-anywhere"
                >
                  {formatMoney(data.expense, data.currency)}
                </dd>
              </div>
            </dl>
          </>
        ) : isError ? (
          <div className="mt-6 flex flex-wrap items-center gap-3 pb-4 text-base">
            <p>No se pudo cargar el resumen.</p>
            <Button
              type="button"
              variant="secondary"
              className="min-h-11 px-4"
              onClick={() => void refetch()}
            >
              Reintentar
            </Button>
          </div>
        ) : (
          <LoadingRegion className="mt-6 flex flex-col gap-4 pb-4">
            <div aria-hidden className="h-12 w-3/4 animate-pulse rounded-stock bg-on-accent/15" />
            <div className="grid grid-cols-2 gap-4 border-t border-dashed border-[color:var(--color-accent-strong)] pt-4">
              <div aria-hidden className="h-8 animate-pulse rounded-stock bg-on-accent/15" />
              <div aria-hidden className="h-8 animate-pulse rounded-stock bg-on-accent/15" />
            </div>
          </LoadingRegion>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link
          to="/expenses?nuevo=1"
          className="stock-primary inline-flex min-h-12 items-center gap-2 px-5 text-sm font-semibold"
        >
          <Plus aria-hidden size={18} strokeWidth={2.5} />
          Nuevo movimiento
        </Link>
        <Link to="/expenses" className={quietLink}>
          Ver gastos
        </Link>
      </div>
    </section>
  );
}

function HabitRow({ habit }: { habit: Habit }) {
  const toggle = useToggleHabit();
  return (
    <li className="flex flex-wrap items-center gap-4 py-3">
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
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <span className="truncate text-base font-semibold">{habit.name}</span>
        <span className="inline-flex shrink-0 items-center gap-1 text-sm text-ink-muted tabular-nums">
          <Flame aria-hidden size={14} />
          {`Racha: ${habit.currentStreak} ${habit.currentStreak === 1 ? 'día' : 'días'}`}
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

function HabitsToday() {
  const { data, isError, refetch } = useHabits();
  // Solo los que tocan hoy (el último día de la matriz es "hoy" del usuario).
  const today = data?.filter((h) => h.week.at(-1)?.target ?? true) ?? [];
  const done = today.filter((h) => h.doneToday).length;
  return (
    <section aria-label="Hábitos de hoy" className="card flex min-w-0 flex-col gap-2 p-6 sm:p-7">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg">Hábitos de hoy</h2>
        {today.length > 0 && (
          <p className="text-sm text-ink-muted tabular-nums">{`${done} de ${today.length} hechos`}</p>
        )}
      </div>
      {!data &&
        (isError ? (
          <div className="py-2">
            <QueryError message="No se pudieron cargar." onRetry={() => void refetch()} />
          </div>
        ) : (
          <LoadingRegion className="flex flex-col gap-3 py-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </LoadingRegion>
        ))}
      {data && today.length === 0 && (
        <p className="py-4 text-base text-ink-muted">
          {data.length === 0 ? 'Todavía no tenés hábitos.' : 'Hoy no te toca ninguno.'}
        </p>
      )}
      {today.length > 0 && (
        <ul className="flex flex-col divide-y divide-dashed divide-line">
          {today.map((h) => (
            <HabitRow key={h.id} habit={h} />
          ))}
        </ul>
      )}
      <div className="mt-auto pt-2">
        <Link to="/habits" className={quietLink}>
          {data?.length === 0 ? 'Crear un hábito' : 'Ver hábitos'}
        </Link>
      </div>
    </section>
  );
}

function RemindersToday() {
  const { data, isError, refetch } = useReminders();
  const sections = data ? classifyReminders(data.reminders, data.today) : null;
  const today = sections?.today ?? [];
  const overdue = sections?.overdue.length ?? 0;
  const done = today.filter((o) => o.done).length;
  return (
    <section
      aria-label="Recordatorios de hoy"
      className="card flex min-w-0 flex-col gap-2 p-6 sm:p-7"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg">Recordatorios de hoy</h2>
        {today.length > 0 && (
          <p className="text-sm text-ink-muted tabular-nums">{`${done} de ${today.length} hechos`}</p>
        )}
      </div>
      {!data &&
        (isError ? (
          <div className="py-2">
            <QueryError message="No se pudieron cargar." onRetry={() => void refetch()} />
          </div>
        ) : (
          <LoadingRegion className="flex flex-col gap-3 py-3">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </LoadingRegion>
        ))}
      {data && today.length === 0 && (
        <p className="py-4 text-base text-ink-muted">
          {data.reminders.length === 0
            ? 'Todavía no tenés recordatorios.'
            : 'No tenés nada para hoy.'}
        </p>
      )}
      {today.length > 0 && (
        <ul className="flex flex-col divide-y divide-dashed divide-line">
          {today.map(({ reminder, date, done: isDone }) => (
            <li key={reminder.id} className="flex flex-wrap items-center gap-4 py-3">
              <ReminderCheck reminder={reminder} date={date} done={isDone} size="lg" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  className={`truncate text-base font-semibold ${isDone ? 'line-through opacity-60' : ''}`}
                >
                  {reminder.title}
                </span>
                {reminder.time && (
                  <span className="text-sm text-ink-muted tabular-nums">{reminder.time}</span>
                )}
                <ReminderCategoryTag categoryId={reminder.categoryId} />
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-x-4 pt-2">
        {overdue > 0 && (
          <Link to="/reminders" className={dangerLink}>
            {`${overdue} ${overdue === 1 ? 'vencido' : 'vencidos'}`}
          </Link>
        )}
        <Link to="/reminders" className={quietLink}>
          {data?.reminders.length === 0 ? 'Crear un recordatorio' : 'Ver recordatorios'}
        </Link>
      </div>
    </section>
  );
}

const CALCULATORS = [
  {
    key: 'splits',
    to: '/splits',
    title: 'Dividir gastos',
    hint: 'Quién le paga a quién.',
    Icon: Users,
  },
  {
    key: 'payments',
    to: '/payments',
    title: 'Cómo pagar',
    hint: 'Contado o cuotas.',
    Icon: Scale,
  },
] as const;

/** Las calculadoras no tienen bloque propio en el Hub: solo un acceso directo cada una. */
function CalculatorShortcuts({ enabled }: { enabled: readonly ModuleKey[] }) {
  const items = CALCULATORS.filter((c) => enabled.includes(c.key));
  return (
    <section aria-label="Calculadoras" className="card flex min-w-0 flex-col gap-2 p-6 sm:p-7">
      <h2 className="text-lg">Calculadoras</h2>
      <ul className="flex flex-col divide-y divide-dashed divide-line">
        {items.map(({ key, to, title, hint, Icon }) => (
          <li key={key}>
            <Link
              to={to}
              className="-mx-2 flex min-h-12 items-center gap-4 rounded-stock px-2 py-3 transition-colors hover:bg-sunken"
            >
              <Icon aria-hidden size={20} className="shrink-0 text-ink-muted" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={`${quietLink} min-h-0 px-0`}>{title}</span>
                <span className="text-sm text-ink-muted">{hint}</span>
              </span>
              <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HubPage() {
  const { state } = useAuth();
  const { data: me } = useMe();
  const user = me?.user ?? state.user;
  const expenses = useModuleEnabled('expenses');
  const habits = useModuleEnabled('habits');
  const reminders = useModuleEnabled('reminders');
  const splits = useModuleEnabled('splits');
  const payments = useModuleEnabled('payments');
  const groups = useModuleEnabled('groups');
  const calculators = [splits && 'splits', payments && 'payments'].filter(
    (k): k is ModuleKey => k !== false,
  );
  const month = useToday().slice(0, 7);

  return (
    <>
      <PageHeader title="Resumen">{user ? `Hola, ${user.name}` : undefined}</PageHeader>
      {expenses || habits || reminders || calculators.length > 0 ? (
        <div className="grid max-w-4xl grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,6fr)]">
          {expenses && <MonthSheet month={month} />}
          {habits && <HabitsToday />}
          {reminders && <RemindersToday />}
          {calculators.length > 0 && <CalculatorShortcuts enabled={calculators} />}
        </div>
      ) : groups ? (
        <p className="text-base text-ink-muted">
          Tus gastos compartidos están en{' '}
          <Link
            to="/groups"
            className="font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
          >
            Grupos
          </Link>
        </p>
      ) : (
        <p className="text-base text-ink-muted">
          No tenés módulos activos.{' '}
          <Link
            to="/modules"
            className="font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
          >
            Activá uno
          </Link>
        </p>
      )}
    </>
  );
}
