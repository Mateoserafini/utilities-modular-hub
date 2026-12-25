import { Scale, Users } from 'lucide-react';
import { Link } from 'react-router';
import { useAuth } from '../../app/auth/useAuth';
import { useToday } from '../../app/useToday';
import { PageHeader } from '../../core/components/PageHeader';
import { useMe, useModuleEnabled } from '../profile/useMe';
import { FirstSteps } from './FirstSteps';
import { GroupsCard } from './GroupsCard';
import { MonthSheet } from './MonthSheet';
import { TodayCard } from './TodayCard';

const CALCULATORS = [
  { key: 'splits', to: '/splits', title: 'Dividir gastos', Icon: Users },
  { key: 'payments', to: '/payments', title: 'Cómo pagar', Icon: Scale },
] as const;

/** Las calculadoras no tienen bloque propio en el Hub: solo un acceso directo cada una. */
function CalculatorShortcuts({ items }: { items: (typeof CALCULATORS)[number][] }) {
  return (
    <section aria-label="Calculadoras">
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
        {items.map(({ key, to, title, Icon }) => (
          <li key={key} className="flex">
            <Link
              to={to}
              className="stock flex min-h-14 w-full items-center justify-center gap-2 px-2 text-center text-sm font-semibold"
            >
              <Icon aria-hidden size={18} className="shrink-0" />
              {title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "martes 22 de diciembre". */
const longDay = new Intl.DateTimeFormat('es-AR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

const block = 'flex min-w-0 flex-col gap-6 empty:hidden';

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
  const enabled = { splits, payments };
  const calculators = CALCULATORS.filter((c) => enabled[c.key]);
  const today = useToday();
  // Recién con los módulos conocidos: apagado, Grupos no se pide.
  const showGroups = Boolean(me && groups);
  // Con plata o Grupos, Hoy tiene algo al lado; con los dos, ocupa las dos filas.
  const beside = expenses || showGroups;
  const stacked = expenses && showGroups;

  return (
    <>
      <PageHeader title="Resumen">
        {user ? (
          <>
            {`Hola, ${user.name}`}
            <span>{` · ${longDay.format(new Date(`${today}T12:00:00Z`)).replace(',', '')}`}</span>
          </>
        ) : undefined}
      </PageHeader>
      {expenses || habits || reminders || groups || calculators.length > 0 ? (
        // Dos columnas en desktop; con una sola, angosta. El DOM sigue el orden de lectura.
        <div
          className={`flex max-w-4xl flex-col gap-6 lg:gap-8 ${beside ? 'lg:has-[[data-today]:empty]:max-w-2xl' : 'lg:max-w-2xl'}`}
        >
          <div
            className={`grid grid-cols-1 gap-6 empty:hidden lg:items-start lg:gap-8 ${
              beside
                ? 'lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:has-[>[data-today]:empty]:grid-cols-1'
                : ''
            } ${stacked ? 'lg:grid-rows-[auto_1fr]' : ''}`}
          >
            {expenses && <MonthSheet month={today.slice(0, 7)} />}
            {/* En desktop, al lado de la plata y de Grupos, que quedan uno debajo del otro. */}
            <div
              data-today
              className={`${block} ${stacked ? 'lg:col-start-2 lg:row-span-2 lg:row-start-1' : ''}`}
            >
              {(habits || reminders) && <TodayCard habits={habits} reminders={reminders} />}
              {/* Sin saber los módulos ni la cuenta no hay qué sugerir. */}
              {me && (
                <FirstSteps
                  key={me.user.id}
                  userId={me.user.id}
                  demo={Boolean(state.user?.demoExpiresAt)}
                  modules={{ expenses, habits, reminders, payments }}
                />
              )}
            </div>
            {showGroups && <GroupsCard />}
          </div>
          {calculators.length > 0 && <CalculatorShortcuts items={calculators} />}
        </div>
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
