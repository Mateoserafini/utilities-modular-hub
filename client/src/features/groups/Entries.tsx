import { HandCoins, Pencil, Receipt, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import type { GroupDetail, GroupEntry } from '@hub/shared';
import { Button } from '../../core/components/Button';
import { LoadingRegion, QueryError, Skeleton } from '../../core/components/Skeleton';
import { formatDay, formatMoney } from '../../core/utils/money';
import { FormError } from '../auth/FormError';
import { ExpenseForm } from './ExpenseForm';
import { errorMessage, memberNames } from './labels';
import { PaymentForm } from './PaymentForm';
import { useDeleteEntry, useGroupEntries, useSaveExpense, useSavePayment } from './useGroups';

type Mode = { kind: 'idle' } | { kind: 'edit' | 'confirm'; id: string };

const iconButton =
  'grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken active:bg-paper-3';

/** Gastos y pagos, los más nuevos primero, con "Ver más". */
export function Entries({
  group,
  query,
}: {
  group: GroupDetail;
  query: ReturnType<typeof useGroupEntries>;
}) {
  const headingId = useId();
  const names = memberNames(group);
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const saveExpense = useSaveExpense(group.id);
  const savePayment = useSavePayment(group.id);
  const remove = useDeleteEntry(group.id);
  const entries = query.data?.pages.flatMap((page) => page.data);

  const reset = () => {
    saveExpense.reset();
    savePayment.reset();
    remove.reset();
  };
  const open = (next: Mode) => {
    reset();
    setMode(next);
  };
  const close = () => open({ kind: 'idle' });

  // Si la fila que se editaba ya no está (la borraron), su error no puede desaparecer con ella.
  const lostRow = mode.kind === 'edit' && entries && !entries.some((e) => e.id === mode.id);
  const sectionError = remove.error ?? (lostRow ? (saveExpense.error ?? savePayment.error) : null);

  function describe(entry: GroupEntry) {
    const day = formatDay(entry.date);
    if (entry.kind === 'expense') {
      const payer = names.isMe(entry.paidByMemberId)
        ? 'Pagaste vos'
        : `Pagó ${names.name(entry.paidByMemberId)}`;
      return {
        title: entry.description,
        label: entry.description,
        meta: `${payer} · ${day}`,
        detail: `Entre ${entry.shares.map((s) => names.name(s.memberId)).join(', ')}`,
      };
    }
    const { fromMemberId: from, toMemberId: to } = entry;
    return {
      title: names.isMe(from)
        ? `Le pagaste a ${names.name(to)}`
        : names.isMe(to)
          ? `${names.name(from)} te pagó`
          : `${names.name(from)} le pagó a ${names.name(to)}`,
      label: `pago de ${names.full(from)} a ${names.full(to)}`,
      meta: `Pago · ${day}`,
      detail: null,
    };
  }

  function renderForm(entry: GroupEntry, label: string) {
    if (entry.kind === 'expense') {
      return (
        <ExpenseForm
          title={`Editar ${label}`}
          group={group}
          initial={entry}
          pending={saveExpense.isPending}
          error={errorMessage(saveExpense.error)}
          onCancel={close}
          onSubmit={(input) =>
            saveExpense.mutate({ entryId: entry.id, input }, { onSuccess: close })
          }
        />
      );
    }
    return (
      <PaymentForm
        title="Editar pago"
        group={group}
        initial={entry}
        pending={savePayment.isPending}
        error={errorMessage(savePayment.error)}
        onCancel={close}
        onSubmit={(input) => savePayment.mutate({ entryId: entry.id, input }, { onSuccess: close })}
      />
    );
  }

  return (
    <section aria-labelledby={headingId} className="card flex flex-col gap-1 p-5">
      <h2 id={headingId} className="text-lg">
        Movimientos
      </h2>
      {query.isPending && (
        <LoadingRegion className="flex flex-col gap-3 pt-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </LoadingRegion>
      )}
      {entries?.length === 0 && (
        <p className="py-2 text-base text-ink-muted">Todavía no hay gastos ni pagos.</p>
      )}
      {entries && entries.length > 0 && (
        <ul className="flex flex-col divide-y divide-line">
          {entries.map((entry) => {
            const { title, label, meta, detail } = describe(entry);
            if (mode.kind === 'edit' && mode.id === entry.id) {
              return (
                <li key={entry.id} className="py-2">
                  {renderForm(entry, label)}
                </li>
              );
            }
            const Icon = entry.kind === 'expense' ? Receipt : HandCoins;
            return (
              <li key={entry.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink-muted">
                    <Icon aria-hidden size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold wrap-anywhere">{title}</p>
                    <p className="text-sm text-ink-muted">{meta}</p>
                    {detail && <p className="text-sm text-ink-muted wrap-anywhere">{detail}</p>}
                  </div>
                  <p className="shrink-0 text-right text-sm font-semibold tabular-nums">
                    {formatMoney(entry.amount, entry.currency)}
                  </p>
                </div>
                {mode.kind === 'confirm' && mode.id === entry.id ? (
                  <div className="flex flex-wrap items-center justify-end gap-2 sm:shrink-0">
                    <Button variant="ghost" onClick={close}>
                      Cancelar
                    </Button>
                    <Button
                      variant="danger"
                      disabled={remove.isPending}
                      onClick={() =>
                        remove.mutate(
                          { kind: entry.kind, entryId: entry.id },
                          { onSettled: () => setMode({ kind: 'idle' }) },
                        )
                      }
                    >
                      Confirmar
                    </Button>
                  </div>
                ) : (
                  (entry.canEdit || entry.canDelete) && (
                    <div className="-mr-2 flex items-center justify-end sm:shrink-0">
                      {entry.canEdit && (
                        <button
                          type="button"
                          aria-label={`Editar ${label}`}
                          onClick={() => open({ kind: 'edit', id: entry.id })}
                          className={`${iconButton} hover:text-ink`}
                        >
                          <Pencil aria-hidden size={18} />
                        </button>
                      )}
                      {entry.canDelete && (
                        <button
                          type="button"
                          aria-label={`Eliminar ${label}`}
                          onClick={() => open({ kind: 'confirm', id: entry.id })}
                          className={`${iconButton} hover:text-danger`}
                        >
                          <Trash2 aria-hidden size={18} />
                        </button>
                      )}
                    </div>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
      <FormError message={errorMessage(sectionError)} />
      {query.isError && (
        <QueryError
          message="No se pudieron cargar los movimientos."
          onRetry={() => void query.refetch()}
        />
      )}
      {query.hasNextPage && (
        <Button
          type="button"
          variant="secondary"
          className="mt-2 self-center"
          disabled={query.isFetchingNextPage}
          aria-busy={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Ver más
        </Button>
      )}
    </section>
  );
}
