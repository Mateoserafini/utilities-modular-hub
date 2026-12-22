import { ChevronLeft, ChevronRight, Pencil, Plus, Repeat, Tags, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { shiftMonth, type Transaction } from '@hub/shared';
import { useAuth } from '../../app/auth/useAuth';
import { useToday } from '../../app/useToday';
import { ApiRequestError } from '../../core/api/http';
import { Button } from '../../core/components/Button';
import { CategoryBadge } from '../../core/components/CategoryIcon';
import { PageHeader } from '../../core/components/PageHeader';
import { LoadingRegion, QueryError, Skeleton } from '../../core/components/Skeleton';
import { formatDay, formatMoney, formatMonth } from '../../core/utils/money';
import { FormError } from '../auth/FormError';
import { useMe } from '../profile/useMe';
import { useCategories } from './categories/useCategories';
import { MonthSummary } from './report/MonthSummary';
import { TransactionForm } from './transactions/TransactionForm';
import {
  useCreateTransaction,
  useDeleteTransaction,
  useTransactions,
  useUpdateTransaction,
} from './transactions/useTransactions';

const message = (err: unknown) =>
  err instanceof ApiRequestError ? err.message : err ? 'No se pudo guardar.' : null;

type Mode =
  | { kind: 'idle' }
  | { kind: 'create' }
  // `month`: el listado donde está la fila, para que un cambio de día no la saque de la vista.
  | { kind: 'edit'; id: string; month: string }
  | { kind: 'confirm'; id: string; month: string };

const titleOf = (t: Transaction) => t.description ?? t.category.name;

export function ExpensesPage() {
  const { state } = useAuth();
  const { data: me } = useMe();
  const user = me?.user ?? state.user!;
  const today = useToday();
  const [params, setParams] = useSearchParams();
  // ?nuevo=1 (acción rápida o Hub) abre el compositor directamente.
  const [mode, setMode] = useState<Mode>(
    params.get('nuevo') === '1' ? { kind: 'create' } : { kind: 'idle' },
  );
  const currentMonth = today.slice(0, 7);
  const heldMonth = mode.kind === 'edit' || mode.kind === 'confirm' ? mode.month : null;
  // null: no se eligió un mes, se sigue el de hoy.
  const [pickedMonth, setPickedMonth] = useState<string | null>(null);
  const month = pickedMonth ?? heldMonth ?? currentMonth;
  const showMonth = (next: string) =>
    setPickedMonth(next === currentMonth && heldMonth === null ? null : next);
  useEffect(() => {
    if (!params.has('nuevo')) return;
    if (params.get('nuevo') === '1') setMode({ kind: 'create' });
    setParams({}, { replace: true });
  }, [params, setParams]);

  const { data: transactions, isPending, isError, refetch } = useTransactions(month);
  const { data: categories = [] } = useCategories();
  const create = useCreateTransaction();
  const update = useUpdateTransaction();
  const remove = useDeleteTransaction();

  const close = () => {
    setMode({ kind: 'idle' });
    create.reset();
    update.reset();
    remove.reset();
  };

  function changeMonth(delta: number) {
    remove.reset();
    showMonth(shiftMonth(month, delta));
  }

  return (
    <>
      <PageHeader title="Gastos" />
      <div className="mb-6 flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center justify-between gap-1 rounded-stock bg-surface ring-1 ring-line sm:flex-none">
          <button
            type="button"
            aria-label="Mes anterior"
            onClick={() => changeMonth(-1)}
            className="grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-ink"
          >
            <ChevronLeft aria-hidden size={18} />
          </button>
          <span
            className="min-w-0 truncate text-center text-sm font-semibold sm:min-w-36"
            aria-live="polite"
          >
            {formatMonth(month)}
          </span>
          <button
            type="button"
            aria-label="Mes siguiente"
            onClick={() => changeMonth(1)}
            className="grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-ink"
          >
            <ChevronRight aria-hidden size={18} />
          </button>
        </div>
        <Link
          to="/expenses/categories"
          className="stock inline-flex h-12 shrink-0 items-center gap-2 px-3.5 text-sm font-semibold sm:px-4"
        >
          <Tags aria-hidden size={18} className="hidden sm:block" />
          Categorías
        </Link>
      </div>

      <div className="mb-6 max-w-4xl">
        <MonthSummary month={month} />
      </div>

      <div className="flex max-w-4xl flex-col gap-4">
        {mode.kind === 'create' ? (
          <TransactionForm
            title="Nuevo movimiento"
            categories={categories}
            today={today}
            baseCurrency={user.baseCurrency}
            cardPaymentMode={user.cardPaymentMode}
            iibbRate={user.iibbRate}
            pending={create.isPending}
            error={message(create.error)}
            onCancel={close}
            onSubmit={(values) =>
              create.mutate(values, {
                onSuccess: (created) => {
                  close();
                  showMonth(created.occurredAt.slice(0, 7));
                },
              })
            }
          />
        ) : (
          <Button className="self-start" onClick={() => setMode({ kind: 'create' })}>
            <Plus aria-hidden size={18} />
            Nuevo movimiento
          </Button>
        )}

        {isPending && (
          <LoadingRegion className="card flex flex-col gap-3 p-4">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </LoadingRegion>
        )}
        {isError && (
          <QueryError
            message="No se pudieron cargar los movimientos."
            onRetry={() => void refetch()}
          />
        )}

        {transactions && (
          <ul aria-label="Movimientos" className="flex flex-col divide-y divide-line card">
            {transactions.length === 0 && (
              <li className="px-4 py-6 text-sm text-ink-muted">No hay movimientos en este mes.</li>
            )}
            {transactions.map((t) =>
              mode.kind === 'edit' && mode.id === t.id ? (
                <li key={t.id} className="p-2">
                  <TransactionForm
                    title="Editar movimiento"
                    categories={categories}
                    today={today}
                    baseCurrency={t.baseCurrency}
                    cardPaymentMode={user.cardPaymentMode}
                    iibbRate={user.iibbRate}
                    initial={t}
                    pending={update.isPending}
                    error={message(update.error)}
                    onCancel={close}
                    onSubmit={(input) => update.mutate({ id: t.id, input }, { onSuccess: close })}
                  />
                </li>
              ) : (
                <li
                  key={t.id}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="shrink-0">
                      <CategoryBadge icon={t.category.icon} color={t.category.color} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-base font-medium">{titleOf(t)}</p>
                      <p className="flex items-center gap-1.5 truncate text-sm text-ink-muted">
                        {t.description ? `${t.category.name}, ` : ''}
                        {formatDay(t.occurredAt)}
                        {t.isRecurring && <Repeat role="img" aria-label="Mensual" size={14} />}
                      </p>
                    </div>
                    <p
                      className={`shrink-0 text-right text-sm font-semibold tabular-nums ${
                        t.type === 'income' ? 'text-positive' : 'text-ink'
                      }`}
                    >
                      {`${t.type === 'income' ? '+' : '−'}${formatMoney(t.amount, t.currency)}`}
                      {t.currency !== t.baseCurrency && (
                        <span className="block text-right text-xs font-normal text-ink-muted">
                          {`≈ ${formatMoney(t.baseAmount, t.baseCurrency)}`}
                        </span>
                      )}
                    </p>
                  </div>
                  {mode.kind === 'confirm' && mode.id === t.id ? (
                    <div className="flex flex-wrap items-center justify-end gap-2 sm:shrink-0">
                      <Button variant="ghost" onClick={close}>
                        Cancelar
                      </Button>
                      <Button
                        variant="danger"
                        disabled={remove.isPending}
                        onClick={() =>
                          remove.mutate(t.id, { onSuccess: () => setMode({ kind: 'idle' }) })
                        }
                      >
                        Confirmar
                      </Button>
                    </div>
                  ) : (
                    <div className="-mr-2 flex items-center justify-end sm:shrink-0">
                      <button
                        type="button"
                        aria-label={`Editar ${titleOf(t)}`}
                        onClick={() => {
                          update.reset();
                          remove.reset();
                          setMode({ kind: 'edit', id: t.id, month });
                        }}
                        className="grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-ink active:bg-line"
                      >
                        <Pencil aria-hidden size={18} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Eliminar ${titleOf(t)}`}
                        onClick={() => {
                          remove.reset();
                          setMode({ kind: 'confirm', id: t.id, month });
                        }}
                        className="grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-danger active:bg-line"
                      >
                        <Trash2 aria-hidden size={18} />
                      </button>
                    </div>
                  )}
                </li>
              ),
            )}
          </ul>
        )}
        <FormError message={remove.error ? message(remove.error) : null} />
      </div>
    </>
  );
}
