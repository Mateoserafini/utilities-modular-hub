import { Check, Flame, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { todayInTimeZone, type Habit } from '@hub/shared';
import { useAuth } from '../../app/auth/useAuth';
import { HabitIcon } from '../../shared/components/HabitIcon';
import { inkClass } from '../../shared/utils/color';
import { PageHeader } from '../../shared/components/PageHeader';
import { formatMoney, formatMonth } from '../../shared/utils/money';
import { useHabits, useToggleHabit } from '../habits/useHabits';
import { useMe, useModuleEnabled } from '../profile/useMe';
import { useMonthlyReport } from '../expenses/report/useMonthlyReport';

const cardClass = 'flex min-w-0 flex-col gap-4 rounded-xl border border-line bg-surface p-5';
const linkClass =
  'inline-flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-ink-muted hover:bg-sunken hover:text-ink active:bg-line';

function ExpensesCard({ month }: { month: string }) {
  const { data, isError } = useMonthlyReport(month);
  const negative = data?.balance.startsWith('-');
  return (
    <section aria-label="Gastos del mes" className={cardClass}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">Gastos</h2>
        <p className="text-sm text-ink-muted">{formatMonth(month)}</p>
      </div>
      {data ? (
        <>
          <div>
            <p className="text-sm text-ink-muted">Balance</p>
            <p
              className={`text-3xl font-semibold tabular-nums ${negative ? 'text-danger' : 'text-ink'}`}
            >
              {negative
                ? `−${formatMoney(data.balance.slice(1), data.currency)}`
                : formatMoney(data.balance, data.currency)}
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-ink-muted">Ingresos</dt>
              <dd className="font-medium tabular-nums text-accent">
                {formatMoney(data.income, data.currency)}
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">Gastos</dt>
              <dd className="font-medium tabular-nums">
                {formatMoney(data.expense, data.currency)}
              </dd>
            </div>
          </dl>
        </>
      ) : (
        <p className="text-sm text-ink-muted">
          {isError ? 'No se pudo cargar el resumen.' : 'Cargando…'}
        </p>
      )}
      <div className="mt-auto flex flex-wrap gap-2">
        <Link
          to="/expenses?nuevo=1"
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-on-accent hover:bg-accent-strong active:bg-accent-strong"
        >
          <Plus aria-hidden size={18} />
          Nuevo movimiento
        </Link>
        <Link to="/expenses" className={linkClass}>
          Ver gastos
        </Link>
      </div>
    </section>
  );
}

function HabitRow({ habit }: { habit: Habit }) {
  const toggle = useToggleHabit();
  return (
    <li className="flex items-center gap-3 py-2">
      <button
        type="button"
        aria-pressed={habit.doneToday}
        aria-label={
          habit.doneToday ? `Desmarcar ${habit.name} de hoy` : `Marcar ${habit.name} como hecho hoy`
        }
        disabled={toggle.isPending}
        onClick={() => toggle.mutate({ id: habit.id })}
        className={`grid size-11 shrink-0 place-items-center rounded-full border-2 transition-colors disabled:opacity-60 ${
          habit.doneToday ? inkClass(habit.color) : ''
        }`}
        style={
          habit.doneToday
            ? {
                backgroundColor: habit.color,
                borderColor: habit.color,
              }
            : { borderColor: habit.color, color: habit.color }
        }
      >
        {habit.doneToday ? (
          <Check aria-hidden size={22} strokeWidth={3} />
        ) : (
          <HabitIcon icon={habit.icon} size={20} />
        )}
      </button>
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{habit.name}</span>
      <span className="inline-flex shrink-0 items-center gap-1 text-sm text-ink-muted">
        <Flame aria-hidden size={14} />
        {`Racha: ${habit.currentStreak} ${habit.currentStreak === 1 ? 'día' : 'días'}`}
      </span>
    </li>
  );
}

function HabitsCard() {
  const { data, isError } = useHabits();
  // Solo los que tocan hoy (el último día de la matriz es "hoy" del usuario).
  const today = data?.filter((h) => h.week.at(-1)?.target ?? true) ?? [];
  const done = today.filter((h) => h.doneToday).length;
  return (
    <section aria-label="Hábitos de hoy" className={cardClass}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">Hábitos de hoy</h2>
        {today.length > 0 && (
          <p className="text-sm text-ink-muted tabular-nums">{`${done} de ${today.length} hechos`}</p>
        )}
      </div>
      {!data && (
        <p className="text-sm text-ink-muted">{isError ? 'No se pudieron cargar.' : 'Cargando…'}</p>
      )}
      {data && today.length === 0 && (
        <p className="text-sm text-ink-muted">
          {data.length === 0 ? 'Todavía no tenés hábitos.' : 'Hoy no te toca ninguno.'}
        </p>
      )}
      {today.length > 0 && (
        <ul className="flex flex-col divide-y divide-line">
          {today.map((h) => (
            <HabitRow key={h.id} habit={h} />
          ))}
        </ul>
      )}
      <div className="mt-auto">
        <Link to="/habits" className={linkClass}>
          {data?.length === 0 ? 'Crear un hábito' : 'Ver hábitos'}
        </Link>
      </div>
    </section>
  );
}

export function HubPage() {
  const { state } = useAuth();
  const { data: me } = useMe();
  const user = me?.user ?? state.user;
  const expenses = useModuleEnabled('expenses');
  const habits = useModuleEnabled('habits');
  const month = todayInTimeZone(user?.timezone ?? 'America/Argentina/Buenos_Aires').slice(0, 7);

  return (
    <>
      <PageHeader title="Resumen">{user ? `Hola, ${user.name}` : null}</PageHeader>
      {expenses || habits ? (
        <div className="grid max-w-4xl grid-cols-1 gap-4 md:grid-cols-2">
          {expenses && <ExpensesCard month={month} />}
          {habits && <HabitsCard />}
        </div>
      ) : (
        <p className="text-sm text-ink-muted">
          No tenés módulos activos.{' '}
          <Link to="/modules" className="font-medium text-accent hover:text-accent-strong">
            Activá uno
          </Link>
        </p>
      )}
    </>
  );
}
