import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import type { NotificationPreferences } from '@hub/shared';
import { ApiRequestError } from '../../../core/api/http';
import { Button } from '../../../core/components/Button';
import { Switch } from '../../../core/components/Switch';
import { FormError } from '../../auth/FormError';
import { fetchNotificationPreferences, updateNotificationPreferences } from './api';

const QUERY_KEY = ['notifications', 'preferences'];

function TimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <input
      type="time"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="field w-32"
    />
  );
}

function Form({ initial }: { initial: NotificationPreferences }) {
  const queryClient = useQueryClient();
  const [prefs, setPrefs] = useState(initial);
  const [quietOn, setQuietOn] = useState(initial.quietStart !== null);
  const [quietStart, setQuietStart] = useState(initial.quietStart ?? '');
  const [quietEnd, setQuietEnd] = useState(initial.quietEnd ?? '');

  const save = useMutation({
    mutationFn: updateNotificationPreferences,
    onSuccess: (saved) => queryClient.setQueryData(QUERY_KEY, saved),
  });

  function edit(changes: Partial<NotificationPreferences>) {
    save.reset();
    setPrefs((current) => ({ ...current, ...changes }));
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    save.mutate({
      ...prefs,
      quietStart: quietOn ? quietStart || null : null,
      quietEnd: quietOn ? quietEnd || null : null,
    });
  }

  const error = save.error
    ? save.error instanceof ApiRequestError
      ? save.error.message
      : 'No se pudieron guardar los avisos.'
    : null;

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
            setQuietOn(on);
          }}
        />
        {quietOn && (
          <div className="flex flex-wrap items-center gap-3 pb-4 text-sm">
            <TimeField
              label="Desde"
              value={quietStart}
              onChange={(v) => {
                save.reset();
                setQuietStart(v);
              }}
            />
            <TimeField
              label="Hasta"
              value={quietEnd}
              onChange={(v) => {
                save.reset();
                setQuietEnd(v);
              }}
            />
          </div>
        )}
      </div>
      <div className="flex flex-col gap-3 pt-4">
        <FormError message={error} />
        {save.isSuccess && (
          <p role="status" className="text-sm font-semibold text-positive">
            Avisos guardados.
          </p>
        )}
        <Button type="submit" disabled={save.isPending} className="self-start">
          Guardar avisos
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
      className="mt-10 flex max-w-xl flex-col gap-4 border-t border-line pt-8"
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
        <FormError message="No se pudieron cargar tus avisos." />
      ) : null}
    </section>
  );
}
