import { ChevronLeft, ChevronRight, Pencil, Plus, Repeat, Tags, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { shiftMonth, todayInTimeZone, type Transaction } from '@hub/shared';
import { useAuth } from '../../app/auth/useAuth';
import { ApiRequestError } from '../../shared/api/http';
import { Button } from '../../shared/components/Button';
import { CategoryBadge } from '../../shared/components/CategoryIcon';
import { PageHeader } from '../../shared/components/PageHeader';
import { formatDay, formatMoney, formatMonth } from '../../shared/utils/money';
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
  | { kind: 'edit'; id: string }
  | { kind: 'confirm'; id: string };

const titleOf = (t: Transaction) => t.description ?? t.category.name;

export function ExpensesPage() {
  const { state } = useAuth();
  const { data: me } = useMe();
  const user = me?.user ?? state.user!;
  const today = todayInTimeZone(user.timezone);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [params, setParams] = useSearchParams();
  // ?nuevo=1 (acción rápida o Hub) abre el compositor directamente.
  const [mode, setMode] = useState<Mode>(
    params.get('nuevo') === '1' ? { kind: 'create' } : { kind: 'idle' },
  );
  useEffect(() => {
    if (!params.has('nuevo')) return;
    if (params.get('nuevo') === '1') setMode({ kind: 'create' });
    setParams({}, { replace: true });
  }, [params, setParams]);

  const { data: transactions, isPending, isError } = useTransactions(month);
  const { data: categories = [] } = useCategories();
  const create = useCreateTransaction();
  const update = useUpdateTransaction();
  const remove = useDeleteTransaction();

  const close = () => {
    setMode({ kind: 'idle' });
    create.reset();
    update.reset();
  };

  return (
    <>
      <PageHeader title="Gastos" />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-line bg-surface">
          <button
            type="button"
            aria-label="Mes anterior"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            className="grid size-11 place-items-center rounded-lg text-ink-muted hover:text-ink"
          >
            <ChevronLeft aria-hidden size={18} />
          </button>
          <span className="min-w-36 text-center text-sm font-medium" aria-live="polite">
            {formatMonth(month)}
          </span>
          <button
            type="button"
            aria-label="Mes siguiente"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            className="grid size-11 place-items-center rounded-lg text-ink-muted hover:text-ink"
          >
            <ChevronRight aria-hidden size={18} />
          </button>
        </div>
        <Link
          to="/expenses/categories"
          className="inline-flex h-11 items-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-medium hover:bg-sunken"
        >
          <Tags aria-hidden size={18} />
          Categorías
        </Link>
      </div>

      <div className="mb-6 max-w-3xl">
        <MonthSummary month={month} />
      </div>

      <div className="flex max-w-3xl flex-col gap-3">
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
                  setMonth(created.occurredAt.slice(0, 7));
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

        {isPending && <p className="text-sm text-ink-muted">Cargando…</p>}
        {isError && <FormError message="No se pudieron cargar los movimientos." />}

        {transactions && (
          <ul
            aria-label="Movimientos"
            className="flex flex-col divide-y divide-line rounded-xl border border-line bg-surface"
          >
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
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
                >
                  <div className="row-span-2 sm:row-span-1">
                    <CategoryBadge icon={t.category.icon} color={t.category.color} />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{titleOf(t)}</p>
                    <p className="flex items-center gap-1.5 truncate text-sm text-ink-muted">
                      {t.description ? `${t.category.name}, ` : ''}
                      {formatDay(t.occurredAt)}
                      {t.isRecurring && <Repeat aria-label="Mensual" size={14} />}
                    </p>
                  </div>
                  <p
                    className={`text-right text-sm font-semibold tabular-nums ${
                      t.type === 'income' ? 'text-accent' : 'text-ink'
                    }`}
                  >
                    {`${t.type === 'income' ? '+' : '−'}${formatMoney(t.amount, t.currency)}`}
                    {t.currency !== t.baseCurrency && (
                      <span className="block text-right text-xs font-normal text-ink-muted">
                        {`≈ ${formatMoney(t.baseAmount, t.baseCurrency)}`}
                      </span>
                    )}
                  </p>
                  {mode.kind === 'confirm' && mode.id === t.id ? (
                    <div className="col-span-2 col-start-2 flex items-center justify-end gap-1 sm:col-span-1 sm:col-start-auto">
                      <Button variant="ghost" onClick={() => setMode({ kind: 'idle' })}>
                        Cancelar
                      </Button>
                      <Button
                        disabled={remove.isPending}
                        onClick={() =>
                          remove.mutate(t.id, { onSuccess: () => setMode({ kind: 'idle' }) })
                        }
                      >
                        Confirmar
                      </Button>
                    </div>
                  ) : (
                    <div className="col-start-3 -mr-2 flex items-center justify-self-end sm:col-start-auto sm:mr-0">
                      <button
                        type="button"
                        aria-label={`Editar ${titleOf(t)}`}
                        onClick={() => {
                          update.reset();
                          setMode({ kind: 'edit', id: t.id });
                        }}
                        className="grid size-11 place-items-center rounded-lg text-ink-muted hover:bg-sunken hover:text-ink active:bg-line"
                      >
                        <Pencil aria-hidden size={18} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Eliminar ${titleOf(t)}`}
                        onClick={() => setMode({ kind: 'confirm', id: t.id })}
                        className="grid size-11 place-items-center rounded-lg text-ink-muted hover:bg-sunken hover:text-danger active:bg-line"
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
