import type React from 'react';
import { Check, Flame, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Habit } from '@hub/shared';
import { ApiRequestError } from '../../shared/api/http';
import { Button } from '../../shared/components/Button';
import { HabitIcon } from '../../shared/components/HabitIcon';
import { PageHeader } from '../../shared/components/PageHeader';
import { FormError } from '../auth/FormError';
import { inkClass } from '../../shared/utils/color';
import { HabitForm } from './HabitForm';
import {
  useCreateHabit,
  useDeleteHabit,
  useHabits,
  useToggleHabit,
  useUpdateHabit,
} from './useHabits';

const message = (err: unknown) =>
  err instanceof ApiRequestError ? err.message : err ? 'No se pudo guardar.' : null;

/** Cartulina presionada en el color del usuario: el día (o el check) queda hundido. */
function pressedOn(color: string) {
  return {
    '--edge': '1px',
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

  return (
    <article aria-label={habit.name} className="card flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <button
          type="button"
          aria-pressed={habit.doneToday}
          aria-label={
            habit.doneToday
              ? `Desmarcar ${habit.name} de hoy`
              : `Marcar ${habit.name} como hecho hoy`
          }
          disabled={pendingDate !== null}
          onClick={() => toggle.mutate({ id: habit.id })}
          className={`stock grid size-16 shrink-0 place-items-center rounded-full disabled:opacity-60 ${
            habit.doneToday ? inkClass(habit.color) : ''
          }`}
          style={habit.doneToday ? pressedOn(habit.color) : { color: habit.color }}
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
          </p>
        </div>
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            aria-label={`Editar ${habit.name}`}
            onClick={onEdit}
            className="grid size-11 place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-ink active:bg-paper-3"
          >
            <Pencil aria-hidden size={18} />
          </button>
          <button
            type="button"
            aria-label={`Eliminar ${habit.name}`}
            onClick={onDelete}
            className="grid size-11 place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-danger active:bg-paper-3"
          >
            <Trash2 aria-hidden size={18} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1.5 pb-1">
        {habit.week.map((day) => (
          <button
            key={day.date}
            type="button"
            aria-pressed={day.done}
            aria-label={`${habit.name}, ${dayLabel(day.date)}: ${day.done ? 'hecho' : 'sin hacer'}${day.target ? '' : ' (no toca)'}`}
            disabled={pendingDate !== null}
            onClick={() => toggle.mutate({ id: habit.id, date: day.date })}
            className={`flex h-14 flex-col items-center justify-center rounded-stock ${
              day.done
                ? `stock ${inkClass(habit.color)}`
                : day.target
                  ? 'stock text-ink-muted hover:text-ink'
                  : 'border border-dashed border-edge text-ink-muted hover:bg-sunken hover:text-ink'
            }`}
            style={day.done ? pressedOn(habit.color) : undefined}
          >
            <span aria-hidden className="text-xs">
              {weekdayShort.format(new Date(`${day.date}T12:00:00Z`))}
            </span>
            <span aria-hidden className="text-base font-semibold tabular-nums">
              {Number(day.date.slice(8))}
            </span>
          </button>
        ))}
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
  const { data: habits, isPending, isError } = useHabits();
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  const [notice, setNotice] = useState<string | null>(null);
  const create = useCreateHabit();
  const update = useUpdateHabit();
  const remove = useDeleteHabit();

  const close = () => {
    setMode({ kind: 'idle' });
    create.reset();
    update.reset();
  };

  return (
    <>
      <PageHeader title="Hábitos">Marcá el de hoy en un toque o tildá días anteriores.</PageHeader>
      {notice && (
        <p role="status" className="mb-4 text-sm text-ink-muted">
          {notice}
        </p>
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

        {isPending && <p className="text-sm text-ink-muted">Cargando…</p>}
        {isError && <FormError message="No se pudieron cargar los hábitos." />}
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
                <div className="flex gap-1">
                  <Button variant="ghost" onClick={() => setMode({ kind: 'idle' })}>
                    Cancelar
                  </Button>
                  <Button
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
                setMode({ kind: 'edit', id: habit.id });
              }}
              onDelete={() => setMode({ kind: 'confirm', id: habit.id })}
            />
          );
        })}
        <FormError message={remove.error ? message(remove.error) : null} />
      </div>
    </>
  );
}
