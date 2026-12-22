import { ArrowLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '../../../core/components/Button';
import { PageHeader } from '../../../core/components/PageHeader';
import { LoadingRegion, QueryError, Skeleton } from '../../../core/components/Skeleton';
import { FormError } from '../../auth/FormError';
import { CategoryDot } from '../CategoryDot';
import { errorMessage } from '../ReminderCheck';
import { ReminderCategoryForm } from './ReminderCategoryForm';
import {
  useCreateReminderCategory,
  useDeleteReminderCategory,
  useReminderCategories,
  useUpdateReminderCategory,
} from './useReminderCategories';

type Mode =
  | { kind: 'idle' }
  | { kind: 'create' }
  | { kind: 'edit'; id: string }
  | { kind: 'confirm'; id: string };

/** Categorías de Recordatorios (CU-21): listar, crear, editar y eliminar con confirmación en la fila. */
export function ReminderCategoriesPage() {
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const { data, isPending, isError, refetch } = useReminderCategories();
  const create = useCreateReminderCategory();
  const update = useUpdateReminderCategory();
  const remove = useDeleteReminderCategory();

  const close = () => {
    setMode({ kind: 'idle' });
    create.reset();
    update.reset();
    remove.reset();
  };

  return (
    <>
      <Link
        to="/reminders"
        aria-label="Volver a Recordatorios"
        className="mb-4 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
      >
        <ArrowLeft aria-hidden size={16} />
        Recordatorios
      </Link>
      <PageHeader title="Categorías">
        Elegí un color y un nombre para reconocer tus recordatorios.
      </PageHeader>

      <div className="flex max-w-4xl flex-col gap-3">
        {mode.kind === 'create' ? (
          <ReminderCategoryForm
            title="Nueva categoría"
            pending={create.isPending}
            error={errorMessage(create.error)}
            onCancel={close}
            onSubmit={(values) => create.mutate(values, { onSuccess: close })}
          />
        ) : (
          <Button
            className="self-start"
            onClick={() => {
              close();
              setMode({ kind: 'create' });
            }}
          >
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

        {data && (
          <ul
            aria-label="Categorías de recordatorios"
            className="flex flex-col divide-y divide-line card"
          >
            {data.map((category) =>
              mode.kind === 'edit' && mode.id === category.id ? (
                <li key={category.id} className="p-2">
                  <ReminderCategoryForm
                    title={`Editar ${category.name}`}
                    initial={category}
                    pending={update.isPending}
                    error={errorMessage(update.error)}
                    onCancel={close}
                    onSubmit={(input) =>
                      update.mutate({ id: category.id, input }, { onSuccess: close })
                    }
                  />
                </li>
              ) : (
                <li key={category.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <CategoryDot kind="tag" color={category.color} />
                  <p className="min-w-0 flex-1 truncate text-base font-semibold">{category.name}</p>
                  {mode.kind === 'confirm' && mode.id === category.id ? (
                    <>
                      <p className="basis-full text-sm text-ink-muted">
                        Los recordatorios de esta categoría quedan sin categoría.
                      </p>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button variant="ghost" onClick={close}>
                          Cancelar
                        </Button>
                        <Button
                          variant="danger"
                          disabled={remove.isPending}
                          onClick={() => remove.mutate(category.id, { onSuccess: close })}
                        >
                          Confirmar
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="flex items-center">
                      <button
                        type="button"
                        aria-label={`Editar ${category.name}`}
                        onClick={() => {
                          close();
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
                          close();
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
            {data.length === 0 && (
              <li className="px-4 py-6 text-sm text-ink-muted">Todavía no tenés categorías.</li>
            )}
          </ul>
        )}
        <FormError message={errorMessage(remove.error)} />
      </div>
    </>
  );
}
