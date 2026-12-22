import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import type { NotificationPreferences } from '@hub/shared';
import { ApiRequestError } from '../../../core/api/http';
import { Button } from '../../../core/components/Button';
import { LoadingRegion, QueryError, Skeleton } from '../../../core/components/Skeleton';
import { Switch } from '../../../core/components/Switch';
import { FormError } from '../../auth/FormError';
import { fetchNotificationPreferences, updateNotificationPreferences } from './api';
import { StatusNotice } from '../../../core/components/StatusNotice';

const QUERY_KEY = ['notifications', 'preferences'];

function TimeField({
  label,
  visibleLabel,
  value,
  disabled,
  onChange,
}: {
  label: string;
  visibleLabel?: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  if (visibleLabel) {
    return (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm font-medium text-ink-muted">
          {visibleLabel}
        </label>
        <input
          id={id}
          type="time"
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="field w-auto min-w-40 disabled:cursor-not-allowed disabled:opacity-50"
        />
      </div>
    );
  }
  return (
    <div className="flex items-center gap-2.5">
      <span aria-hidden className="text-sm text-ink-muted">
        A las
      </span>
      <input
        id={id}
        type="time"
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="field w-auto min-w-40 disabled:cursor-not-allowed disabled:opacity-50"
      />
    </div>
  );
}

function Form({ initial }: { initial: NotificationPreferences }) {
  const queryClient = useQueryClient();
  const [prefs, setPrefs] = useState(initial);
  const [quietOn, setQuietOn] = useState(initial.quietStart !== null);
  const [quietStart, setQuietStart] = useState(initial.quietStart ?? '');
  const [quietEnd, setQuietEnd] = useState(initial.quietEnd ?? '');
  const [localError, setLocalError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: updateNotificationPreferences,
    onSuccess: (saved) => {
      queryClient.setQueryData(QUERY_KEY, saved);
      setPrefs(saved);
      setQuietOn(saved.quietStart !== null);
      setQuietStart(saved.quietStart ?? '');
      setQuietEnd(saved.quietEnd ?? '');
    },
  });

  function edit(changes: Partial<NotificationPreferences>) {
    save.reset();
    setLocalError(null);
    setPrefs((current) => ({ ...current, ...changes }));
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (save.isPending) return;
    if (quietOn) {
      if (!quietStart || !quietEnd) {
        setLocalError('Completá el inicio y el fin del horario silencioso.');
        return;
      }
      if (quietStart === quietEnd) {
        setLocalError('El inicio y el fin del horario silencioso tienen que ser distintos.');
        return;
      }
    }
    setLocalError(null);
    save.mutate({
      ...prefs,
      quietStart: quietOn ? quietStart : null,
      quietEnd: quietOn ? quietEnd : null,
    });
  }

  const error =
    localError ??
    (save.error
      ? save.error instanceof ApiRequestError
        ? save.error.message
        : 'No se pudieron guardar los avisos.'
      : null);

  return (
    <form
      aria-label="Qué avisos recibir"
      onSubmit={onSubmit}
      noValidate
      className="flex flex-col divide-y divide-line"
    >
      <Switch
        label="Recibir avisos"
        checked={prefs.enabled}
        onChange={(enabled) => edit({ enabled })}
      />
      <Switch
        label="Recordatorios"
        checked={prefs.remindersEnabled}
        onChange={(remindersEnabled) => edit({ remindersEnabled })}
      />
      <div>
        <Switch
          label="¿Gastaste algo hoy?"
          checked={prefs.expensesNudgeEnabled}
          onChange={(expensesNudgeEnabled) => edit({ expensesNudgeEnabled })}
        />
        <div className="pb-4">
          <TimeField
            label="Hora de ¿Gastaste algo hoy?"
            value={prefs.expensesNudgeTime}
            disabled={!prefs.enabled || !prefs.expensesNudgeEnabled}
            onChange={(expensesNudgeTime) => edit({ expensesNudgeTime })}
          />
        </div>
      </div>
      <div>
        <Switch
          label="Hábitos pendientes"
          checked={prefs.habitsNudgeEnabled}
          onChange={(habitsNudgeEnabled) => edit({ habitsNudgeEnabled })}
        />
        <div className="pb-4">
          <TimeField
            label="Hora de Hábitos pendientes"
            value={prefs.habitsNudgeTime}
            disabled={!prefs.enabled || !prefs.habitsNudgeEnabled}
            onChange={(habitsNudgeTime) => edit({ habitsNudgeTime })}
          />
        </div>
      </div>
      <div>
        <Switch
          label="Horario silencioso"
          description="Frena solo los empujoncitos; los recordatorios avisan igual."
          checked={quietOn}
          onChange={(on) => {
            save.reset();
            setLocalError(null);
            setQuietOn(on);
          }}
        />
        {quietOn && (
          <div className="flex flex-wrap items-end gap-3 pb-4 text-sm">
            <TimeField
              label="Desde"
              visibleLabel="Desde"
              value={quietStart}
              disabled={!prefs.enabled}
              onChange={(v) => {
                save.reset();
                setLocalError(null);
                setQuietStart(v);
              }}
            />
            <TimeField
              label="Hasta"
              visibleLabel="Hasta"
              value={quietEnd}
              disabled={!prefs.enabled}
              onChange={(v) => {
                save.reset();
                setLocalError(null);
                setQuietEnd(v);
              }}
            />
          </div>
        )}
      </div>
      <div className="flex flex-col gap-3 pt-4">
        <FormError message={error} />
        {save.isSuccess && (
          <StatusNotice variant="saved">
            Avisos guardados.
          </StatusNotice>
        )}
        <Button type="submit" disabled={save.isPending} aria-busy={save.isPending} className="self-start">
          {save.isPending ? 'Guardando…' : 'Guardar avisos'}
        </Button>
      </div>
    </form>
  );
}

/** Qué avisos recibe la cuenta (CU-18). No depende de si este dispositivo tiene push activo. */
export function NotificationPreferencesForm() {
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchNotificationPreferences,
    retry: false,
  });

  return (
    <section
      aria-labelledby="notification-preferences-heading"
      className="card flex flex-col gap-4 p-6"
    >
      <div>
        <h2 id="notification-preferences-heading" className="text-lg font-semibold tracking-tight">
          Qué avisos recibir
        </h2>
        <p className="text-sm text-ink-muted">
          Valen para todos tus dispositivos con las notificaciones activas.
        </p>
      </div>
      {query.data ? (
        <Form initial={query.data} />
      ) : query.isError ? (
        <QueryError
          message="No se pudieron cargar tus avisos."
          onRetry={() => void query.refetch()}
        />
      ) : (
        <LoadingRegion className="flex flex-col gap-3">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </LoadingRegion>
      )}
    </section>
  );
}
