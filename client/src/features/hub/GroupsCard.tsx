import { ChevronRight, Users } from 'lucide-react';
import { Link } from 'react-router';
import {
  formatCents,
  GROUP_CURRENCIES,
  toCents,
  type GroupCurrency,
  type GroupSummary,
} from '@hub/shared';
import { useAuth } from '../../app/auth/useAuth';
import { CreateAccountButton } from '../../app/shell/CreateAccountButton';
import { LoadingRegion, Skeleton } from '../../core/components/Skeleton';
import { absoluteAmount, CURRENCY_NAMES, myNetText, peopleCount, signOf } from '../groups/labels';
import { useGroups } from '../groups/useGroups';
import { quietLink } from './quietLink';
import { RetryAlert } from './RetryAlert';

/**
 * Lo que me deben y lo que debo en una moneda, cada uno por su lado (sin compensar grupos entre sí),
 * sumado en centavos.
 */
function totals(groups: GroupSummary[], currency: GroupCurrency): string[] {
  return [1, -1].flatMap((sign) => {
    const sum = groups
      .filter((g) => signOf(g.net[currency]) === sign)
      .reduce((acc, g) => {
        const [integer = '0', decimals = ''] = absoluteAmount(g.net[currency]).split('.');
        return acc + toCents(integer, decimals);
      }, 0n);
    return sum === 0n ? [] : [formatCents(BigInt(sign) * sum)];
  });
}

function MyGroups() {
  const { data: groups, isError, refetch } = useGroups();

  if (!groups) {
    return isError ? (
      <RetryAlert message="No se pudieron cargar tus grupos." onRetry={() => void refetch()} />
    ) : (
      <LoadingRegion className="flex w-full flex-col gap-3">
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="h-12 w-full" />
      </LoadingRegion>
    );
  }

  if (groups.length === 0) {
    return (
      <>
        <p className="text-base text-ink-muted">
          Todavía no tenés grupos. Creá uno para un viaje o la casa e invitá con un link.
        </p>
        <Link to="/groups" className={quietLink}>
          Crear un grupo
        </Link>
      </>
    );
  }

  const nets = GROUP_CURRENCIES.map((currency) => ({
    currency,
    values: totals(groups, currency),
  })).filter((n) => n.values.length > 0);
  return (
    <>
      {nets.length === 0 ? (
        <p className="text-base text-ink-muted">Estás al día</p>
      ) : (
        <dl className="grid w-full gap-2">
          {nets.map(({ currency, values }) => (
            <div key={currency} className="flex flex-wrap justify-between gap-x-3 gap-y-1">
              <dt className="text-ink-muted">{CURRENCY_NAMES[currency]}</dt>
              {values.map((value) => (
                <dd
                  key={value}
                  className={`ml-auto font-semibold tabular-nums ${signOf(value) > 0 ? 'text-positive' : 'text-danger'}`}
                >
                  {myNetText(value, currency)}
                </dd>
              ))}
            </div>
          ))}
        </dl>
      )}
      <ul className="flex w-full flex-col divide-y divide-dashed divide-line border-t border-dashed border-line">
        {groups.map((group) => (
          <li key={group.id}>
            <Link
              to={`/groups/${group.id}`}
              className="-mx-2 flex min-h-13 items-center gap-3 rounded-stock px-2 py-2 transition-colors hover:bg-sunken"
            >
              <Users aria-hidden size={20} className="shrink-0 text-ink-muted" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold break-words">{group.name}</span>
                <span className="text-sm text-ink-muted">{peopleCount(group.memberCount)}</span>
              </span>
              <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Resumen de Grupos. En la demo no se pide nada: solo se explica (como en `DemoGate`). */
export function GroupsCard() {
  const { state } = useAuth();
  const demo = Boolean(state.user?.demoExpiresAt);
  return (
    <section
      aria-label="Grupos"
      className="card flex min-w-0 flex-col items-start gap-3 p-5 sm:p-7"
    >
      <h2 className="text-lg">
        {demo ? (
          'Grupos'
        ) : (
          <Link
            to="/groups"
            className="inline-flex min-h-11 items-center gap-1 underline-offset-4 hover:underline"
          >
            Grupos
            <ChevronRight aria-hidden size={18} />
          </Link>
        )}
      </h2>
      {demo ? (
        <>
          <p className="text-base text-ink-muted">
            Grupos no está en la demo: se comparte con otras personas y necesita tu propia cuenta.
          </p>
          <CreateAccountButton />
        </>
      ) : (
        <MyGroups />
      )}
    </section>
  );
}
