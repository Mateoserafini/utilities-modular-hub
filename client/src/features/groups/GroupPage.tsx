import { ArrowLeft, HandCoins, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiRequestError } from '../../core/api/http';
import { Button } from '../../core/components/Button';
import { PageHeader } from '../../core/components/PageHeader';
import { LoadingRegion, QueryError, Skeleton } from '../../core/components/Skeleton';
import { Balances } from './Balances';
import { DemoGate } from './DemoGate';
import { Entries } from './Entries';
import { ExpenseForm } from './ExpenseForm';
import { GroupSettings } from './GroupSettings';
import { errorMessage, peopleCount, selectableIds } from './labels';
import { Members } from './Members';
import { PaymentForm, type PaymentPrefill } from './PaymentForm';
import { useGroup, useGroupEntries, useSaveExpense, useSavePayment } from './useGroups';

const linkClass =
  'inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2';

type Composer =
  | { kind: 'idle' }
  | { kind: 'expense' }
  // `key`: otro atajo de pago rearma el formulario con sus datos.
  | { kind: 'payment'; key: string; prefill?: PaymentPrefill };

function GroupView({ id }: { id: string }) {
  const { data: group, error, refetch } = useGroup(id);
  const entriesQuery = useGroupEntries(id);
  const [composer, setComposer] = useState<Composer>({ kind: 'idle' });
  const saveExpense = useSaveExpense(id);
  const savePayment = useSavePayment(id);

  const open = (next: Composer) => {
    saveExpense.reset();
    savePayment.reset();
    setComposer(next);
  };
  const close = () => open({ kind: 'idle' });

  // Un 404 manda aunque haya datos en caché: lo eliminaron o ya no soy miembro.
  if (error instanceof ApiRequestError && error.status === 404) {
    return (
      <div className="card flex max-w-xl flex-col gap-2 p-6">
        <h1 className="text-2xl">No encontramos este grupo</h1>
        <p className="text-base text-ink-muted">
          Puede que lo hayan eliminado o que ya no formes parte.
        </p>
        <Link to="/groups" className={linkClass}>
          Ir a mis grupos
        </Link>
      </div>
    );
  }
  if (!group) {
    return error ? (
      <QueryError
        message={`No se pudo cargar el grupo. ${errorMessage(error)}`}
        onRetry={() => void refetch()}
      />
    ) : (
      <LoadingRegion className="card flex max-w-4xl flex-col gap-3 p-5">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </LoadingRegion>
    );
  }

  const activeCount = selectableIds(group).length;
  const entries = entriesQuery.data?.pages.flatMap((page) => page.data);

  return (
    <>
      <Link to="/groups" aria-label="Volver a Grupos" className={`mb-4 ${linkClass}`}>
        <ArrowLeft aria-hidden size={16} />
        Grupos
      </Link>
      <PageHeader title={group.name}>
        {peopleCount(activeCount)}
        {group.isAdmin ? ' · Administrás' : ''}
      </PageHeader>
      <div className="flex max-w-4xl flex-col gap-4">
        <Balances
          group={group}
          entries={entries}
          onSettle={({ fromMemberId, toMemberId, amount }, currency) =>
            open({
              kind: 'payment',
              key: `${currency}-${fromMemberId}-${toMemberId}`,
              prefill: { fromMemberId, toMemberId, amount, currency },
            })
          }
        />

        {composer.kind === 'idle' && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => open({ kind: 'expense' })}>
              <Plus aria-hidden size={18} />
              Agregar gasto
            </Button>
            {activeCount > 1 && (
              <Button variant="secondary" onClick={() => open({ kind: 'payment', key: 'manual' })}>
                <HandCoins aria-hidden size={18} />
                Registrar pago
              </Button>
            )}
          </div>
        )}
        {composer.kind === 'expense' && (
          <ExpenseForm
            title="Nuevo gasto"
            group={group}
            pending={saveExpense.isPending}
            error={errorMessage(saveExpense.error)}
            onCancel={close}
            onSubmit={(input) =>
              saveExpense.mutate({ entryId: null, input }, { onSuccess: close })
            }
          />
        )}
        {composer.kind === 'payment' && (
          <PaymentForm
            key={composer.key}
            title="Registrar pago"
            group={group}
            {...(composer.prefill ? { prefill: composer.prefill } : {})}
            pending={savePayment.isPending}
            error={errorMessage(savePayment.error)}
            onCancel={close}
            onSubmit={(input) =>
              savePayment.mutate({ entryId: null, input }, { onSuccess: close })
            }
          />
        )}

        <Entries group={group} query={entriesQuery} />
        <Members group={group} />
        <GroupSettings group={group} />
      </div>
    </>
  );
}

export function GroupPage() {
  const { id = '' } = useParams();
  return (
    <DemoGate>
      <GroupView key={id} id={id} />
    </DemoGate>
  );
}
