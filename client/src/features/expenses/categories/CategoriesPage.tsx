import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import type { Category, TransactionType } from '@hub/shared';
import { ApiRequestError } from '../../../core/api/http';
import { Button } from '../../../core/components/Button';
import { CategoryBadge } from '../../../core/components/CategoryIcon';
import { PageHeader } from '../../../core/components/PageHeader';
import { LoadingRegion, QueryError, Skeleton } from '../../../core/components/Skeleton';
import { FormError } from '../../auth/FormError';
import { CategoryForm } from './CategoryForm';
import {
  useCategories,
  useCreateCategory,
  useDeleteCategory,
  useUpdateCategory,
} from './useCategories';
import { StatusNotice } from '../../../core/components/StatusNotice';

const TABS: { type: TransactionType; label: string }[] = [
  { type: 'expense', label: 'Gastos' },
  { type: 'income', label: 'Ingresos' },
];

const message = (err: unknown) =>
  err instanceof ApiRequestError ? err.message : err ? 'No se pudo guardar.' : null;

type Mode =
  | { kind: 'idle' }
  | { kind: 'create' }
  | { kind: 'edit'; id: string }
  | { kind: 'confirm'; id: string };

export function CategoriesPage() {
  const [tab, setTab] = useState<TransactionType>('expense');
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const [notice, setNotice] = useState<string | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const { data, isPending, isError, refetch } = useCategories();
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const remove = useDeleteCategory();

  const visible = (data ?? []).filter((c) => c.type === tab);
  const close = () => {
    setMode({ kind: 'idle' });
    create.reset();
    update.reset();
    remove.reset();
  };

  function selectTab(next: TransactionType) {
    setTab(next);
    close();
    setNotice(null);
  }

  function onTabKeyDown(index: number, event: KeyboardEvent<HTMLButtonElement>) {
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      next = (index + 1) % TABS.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      next = (index - 1 + TABS.length) % TABS.length;
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = TABS.length - 1;
    }
    if (next === null) return;
    event.preventDefault();
    const target = TABS[next];
    if (!target) return;
    selectTab(target.type);
    tabRefs.current[next]?.focus();
  }

  function onDelete(category: Category) {
    remove.mutate(category.id, {
      onSuccess: ({ result }) => {
        setMode({ kind: 'idle' });
        setNotice(
          result === 'archived'
            ? `${category.name} tiene movimientos: quedó archivada y se conserva en tus reportes.`
            : `${category.name} se eliminó.`,
        );
      },
    });
  }

  return (
    <>
      <Link
        to="/expenses"
        className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
      >
        <ArrowLeft aria-hidden size={16} />
        Gastos
      </Link>
      <PageHeader title="Categorías">
        Todas son tuyas: renombralas, cambiales ícono y color.
      </PageHeader>

      <div
        role="tablist"
        aria-label="Tipo de categoría"
        className="mb-4 inline-flex gap-1 rounded-stock bg-sunken p-1"
      >
        {TABS.map(({ type, label }, index) => (
          <button
            key={type}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            aria-selected={tab === type}
            tabIndex={tab === type ? 0 : -1}
            onClick={() => selectTab(type)}
            onKeyDown={(event) => onTabKeyDown(index, event)}
            className={`min-h-11 cursor-pointer rounded-input px-4 text-sm font-medium transition-colors ${
              tab === type ? 'bg-ink text-canvas' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {notice && (
        <StatusNotice variant="hint" className="mb-4">
          {notice}
        </StatusNotice>
      )}

      <div className="flex max-w-4xl flex-col gap-3">
        {mode.kind === 'create' ? (
          <CategoryForm
            title="Nueva categoría"
            pending={create.isPending}
            error={message(create.error)}
            onCancel={close}
            onSubmit={(values) => create.mutate({ ...values, type: tab }, { onSuccess: close })}
          />
        ) : (
          <Button className="self-start" onClick={() => setMode({ kind: 'create' })}>
            <Plus aria-hidden size={18} />
            Nueva categoría
          </Button>
        )}

        {isPending && (
          <LoadingRegion className="card flex flex-col gap-3 p-4">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </LoadingRegion>
        )}
        {isError && (
          <QueryError
            message="No se pudieron cargar las categorías."
            onRetry={() => void refetch()}
          />
        )}

        <ul
          aria-label={tab === 'expense' ? 'Categorías de gastos' : 'Categorías de ingresos'}
          className="flex flex-col divide-y divide-line card"
        >
          {visible.map((category) =>
            mode.kind === 'edit' && mode.id === category.id ? (
              <li key={category.id} className="p-2">
                <CategoryForm
                  title={`Editar ${category.name}`}
                  initial={category}
                  pending={update.isPending}
                  error={message(update.error)}
                  onCancel={close}
                  onSubmit={(input) =>
                    update.mutate({ id: category.id, input }, { onSuccess: close })
                  }
                />
              </li>
            ) : (
              <li
                key={category.id}
                className="flex flex-wrap items-center gap-3 px-4 py-3"
              >
                <CategoryBadge icon={category.icon} color={category.color} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-semibold">{category.name}</p>
                  {category.description && (
                    <p className="truncate text-sm text-ink-muted">{category.description}</p>
                  )}
                </div>
                {mode.kind === 'confirm' && mode.id === category.id ? (
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <Button variant="ghost" onClick={close}>
                      Cancelar
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => onDelete(category)}
                      disabled={remove.isPending}
                    >
                      Confirmar
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center">
                    <button
                      type="button"
                      aria-label={`Editar ${category.name}`}
                      onClick={() => {
                        update.reset();
                        remove.reset();
                        setMode({ kind: 'edit', id: category.id });
                      }}
                      className="grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-ink"
                    >
                      <Pencil aria-hidden size={18} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Eliminar ${category.name}`}
                      onClick={() => {
                        remove.reset();
                        setMode({ kind: 'confirm', id: category.id });
                      }}
                      className="grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-danger"
                    >
                      <Trash2 aria-hidden size={18} />
                    </button>
                  </div>
                )}
              </li>
            ),
          )}
          {data && visible.length === 0 && (
            <li className="px-4 py-6 text-sm text-ink-muted">
              Todavía no tenés categorías de este tipo.
            </li>
          )}
        </ul>
        <FormError message={remove.error ? message(remove.error) : null} />
      </div>
    </>
  );
}
