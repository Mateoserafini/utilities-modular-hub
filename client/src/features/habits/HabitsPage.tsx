import type React from 'react';
import { Check, Flame, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Habit } from '@hub/shared';
import { ApiRequestError } from '../../core/api/http';
import { Button } from '../../core/components/Button';
import { HabitIcon } from '../../core/components/HabitIcon';
import { PageHeader } from '../../core/components/PageHeader';
import { LoadingRegion, QueryError, Skeleton } from '../../core/components/Skeleton';
import { inkClass } from '../../core/utils/color';
import { FormError } from '../auth/FormError';
import { HabitForm } from './HabitForm';
import {
  useCreateHabit,
  useDeleteHabit,
  useHabits,
  useToggleHabit,
  useUpdateHabit,
} from './useHabits';
import { StatusNotice } from '../../core/components/StatusNotice';

const message = (err: unknown) =>
  err instanceof ApiRequestError ? err.message : err ? 'No se pudo guardar.' : null;

/** Cartulina presionada en el color del usuario: el día (o el check) queda hundido. */
function pressedOn(color: string) {
  return {
    background: `var(--grain), ${color}`,
    boxShadow: `0 var(--edge) 0 0 color-mix(in oklab, ${color} 65%, black)`,
  } as React.CSSProperties;
}

const weekdayShort = new Intl.DateTimeFormat('es-AR', { weekday: 'narrow', timeZone: 'UTC' });
const weekdayLong = new Intl.DateTimeFormat('es-AR', { weekday: 'long', timeZone: 'UTC' });
const monthLong = new Intl.DateTimeFormat('es-AR', { month: 'long', timeZone: 'UTC' });

function dayLabel(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return `${weekdayLong.format(d)} ${d.getUTCDate()} de ${monthLong.format(d)}`;
}

function HabitCard({
  habit,
  onEdit,
  onDelete,
}: {
  habit: Habit;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const toggle = useToggleHabit();
  const pendingDate = toggle.isPending ? (toggle.variables?.date ?? 'today') : null;
  const error = message(toggle.error);
  // El server rechaza marcar un día que no toca; desmarcar una marca vieja sigue permitido.
  const restToday = !habit.week.at(-1)?.target && !habit.doneToday;

  return (
    <article aria-label={habit.name} className="card flex flex-col gap-4 p-4 sm:p-6">
      <div className="flex items-start gap-3">
        <button
          type="button"
          aria-pressed={habit.doneToday}
          aria-label={
            habit.doneToday
              ? `Desmarcar ${habit.name} de hoy`
              : restToday
                ? `${habit.name} no toca hoy`
                : `Marcar ${habit.name} como hecho hoy`
          }
          disabled={pendingDate !== null || restToday}
          onClick={() => toggle.mutate({ id: habit.id })}
          className={`grid size-16 shrink-0 cursor-pointer place-items-center rounded-full disabled:cursor-not-allowed disabled:opacity-60 ${
            habit.doneToday ? `stock-pressed ${inkClass(habit.color)}` : 'stock text-ink'
          }`}
          style={
            habit.doneToday
              ? pressedOn(habit.color)
              : {
                  boxShadow: `inset 0 0 0 2px ${habit.color}, 0 var(--edge) 0 0 var(--color-edge)`,
                }
          }
        >
          {habit.doneToday ? (
            <Check aria-hidden size={28} strokeWidth={3} />
          ) : (
            <HabitIcon icon={habit.icon} size={24} />
          )}
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 text-xl break-words">{habit.name}</h2>
          {habit.groupName && <p className="truncate text-sm text-ink-muted">{habit.groupName}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <Flame aria-hidden size={14} />
              {`Racha: ${habit.currentStreak} ${habit.currentStreak === 1 ? 'día' : 'días'}`}
            </span>
            <span>{`Mejor: ${habit.bestStreak}`}</span>
            {restToday && <span>Hoy no toca</span>}
          </p>
        </div>
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            aria-label={`Editar ${habit.name}`}
            onClick={onEdit}
            className="grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-ink active:bg-paper-3"
          >
            <Pencil aria-hidden size={18} />
          </button>
          <button
            type="button"
            aria-label={`Eliminar ${habit.name}`}
            onClick={onDelete}
            className="grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-danger active:bg-paper-3"
          >
            <Trash2 aria-hidden size={18} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-0.5 pb-1 sm:gap-1.5">
        {habit.week.map((day, index) => {
          const isToday = index === habit.week.length - 1;
          return (
            <button
              key={day.date}
              type="button"
              aria-pressed={day.done}
              aria-label={`${habit.name}, ${dayLabel(day.date)}: ${day.done ? 'hecho' : 'sin hacer'}${day.target ? '' : ' (no toca)'}`}
              disabled={pendingDate !== null || (!day.target && !day.done)}
              onClick={() => toggle.mutate({ id: habit.id, date: day.date })}
              className={`flex h-14 cursor-pointer flex-col items-center justify-center rounded-stock disabled:cursor-not-allowed disabled:opacity-60 ${
                day.done
                  ? `stock-pressed ${inkClass(habit.color)}`
                  : day.target
                    ? 'stock border border-ink-muted/70 text-ink-muted hover:text-ink'
                    : 'border border-dashed border-edge text-ink-muted'
              } ${isToday ? 'ring-2 ring-ink/40 ring-offset-1 ring-offset-surface' : ''}`}
              style={day.done ? pressedOn(habit.color) : undefined}
            >
              <span aria-hidden className={`text-xs ${isToday ? 'font-semibold' : ''}`}>
                {isToday ? 'Hoy' : weekdayShort.format(new Date(`${day.date}T12:00:00Z`))}
              </span>
              <span aria-hidden className="text-base font-semibold tabular-nums">
                {Number(day.date.slice(8))}
              </span>
            </button>
          );
        })}
      </div>
      <FormError message={error} />
    </article>
  );
}

type Mode =
  | { kind: 'idle' }
  | { kind: 'create' }
  | { kind: 'edit'; id: string }
  | { kind: 'confirm'; id: string };

export function HabitsPage() {
  const { data: habits, isPending, isError, refetch } = useHabits();
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const [notice, setNotice] = useState<string | null>(null);
  const create = useCreateHabit();
  const update = useUpdateHabit();
  const remove = useDeleteHabit();

  const close = () => {
    setMode({ kind: 'idle' });
    create.reset();
    update.reset();
    remove.reset();
  };

  return (
    <>
      <PageHeader title="Hábitos">Marcá el de hoy en un toque o tildá días anteriores.</PageHeader>
      {notice && (
        <StatusNotice variant="hint" className="mb-4">
          {notice}
        </StatusNotice>
      )}
      <div className="flex max-w-4xl flex-col gap-4">
        {mode.kind === 'create' ? (
          <HabitForm
            title="Nuevo hábito"
            pending={create.isPending}
            error={message(create.error)}
            onCancel={close}
            onSubmit={(values) => create.mutate(values, { onSuccess: close })}
          />
        ) : (
          <Button className="self-start" onClick={() => setMode({ kind: 'create' })}>
            <Plus aria-hidden size={18} />
            Nuevo hábito
          </Button>
        )}

        {isPending && (
          <LoadingRegion className="flex flex-col gap-4">
            <div className="card flex flex-col gap-3 p-5">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          </LoadingRegion>
        )}
        {isError && (
          <QueryError message="No se pudieron cargar los hábitos." onRetry={() => void refetch()} />
        )}
        {habits && habits.length === 0 && (
          <p className="text-sm text-ink-muted">Todavía no tenés hábitos. Creá el primero.</p>
        )}

        {habits?.map((habit) => {
          if (mode.kind === 'edit' && mode.id === habit.id) {
            return (
              <HabitForm
                key={habit.id}
                title={`Editar ${habit.name}`}
                initial={habit}
                pending={update.isPending}
                error={message(update.error)}
                onCancel={close}
                onSubmit={(input) => update.mutate({ id: habit.id, input }, { onSuccess: close })}
              />
            );
          }
          if (mode.kind === 'confirm' && mode.id === habit.id) {
            return (
              <div
                key={habit.id}
                className="flex flex-wrap items-center justify-between gap-3 card p-4"
              >
                <p className="text-sm">{`¿Eliminar ${habit.name}?`}</p>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="ghost" onClick={close}>
                    Cancelar
                  </Button>
                  <Button
                    variant="danger"
                    disabled={remove.isPending}
                    onClick={() =>
                      remove.mutate(habit.id, {
                        onSuccess: ({ result }) => {
                          setMode({ kind: 'idle' });
                          setNotice(
                            result === 'archived'
                              ? `${habit.name} quedó archivado: se conserva su historial.`
                              : `${habit.name} se eliminó.`,
                          );
                        },
                      })
                    }
                  >
                    Confirmar
                  </Button>
                </div>
              </div>
            );
          }
          return (
            <HabitCard
              key={habit.id}
              habit={habit}
              onEdit={() => {
                update.reset();
                remove.reset();
                setMode({ kind: 'edit', id: habit.id });
              }}
              onDelete={() => {
                remove.reset();
                setMode({ kind: 'confirm', id: habit.id });
              }}
            />
          );
        })}
        <FormError message={remove.error ? message(remove.error) : null} />
      </div>
    </>
  );
}
