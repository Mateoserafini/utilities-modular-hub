import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { SUPPORTED_CURRENCIES, type Me, type Theme, type UpdateMeInput } from '@hub/shared';
import { applyTheme } from '../../app/shell/ThemeSync';
import { ApiRequestError } from '../../core/api/http';
import { Button } from '../../core/components/Button';
import { PageHeader } from '../../core/components/PageHeader';
import { LoadingRegion, QueryError, Skeleton } from '../../core/components/Skeleton';
import { TextField } from '../../core/components/TextField';
import { FormError } from '../auth/FormError';
import { AvatarField } from './AvatarField';
import { CardPreferences } from './CardPreferences';
import { DevicesCard } from './notifications/DevicesCard';
import { NotificationPreferencesForm } from './notifications/NotificationPreferencesForm';
import { NotificationsSection } from './notifications/NotificationsSection';
import { useMe, useUpdateMe } from './useMe';
import { StatusNotice } from '../../core/components/StatusNotice';

function timeZones(current: string): string[] {
  try {
    const all = Intl.supportedValuesOf('timeZone');
    return all.includes(current) ? all : [current, ...all];
  } catch {
    return [current];
  }
}

function detectBrowserTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="field">
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </div>
  );
}

const THEME_LABELS: Record<Theme, string> = { light: 'Claro', dark: 'Oscuro' };

function ProfileForm({ me }: { me: Me }) {
  const [form, setForm] = useState<
    Required<Pick<UpdateMeInput, 'name' | 'baseCurrency' | 'timezone' | 'theme'>>
  >({
    name: me.user.name,
    baseCurrency: me.user.baseCurrency as NonNullable<UpdateMeInput['baseCurrency']>,
    timezone: me.user.timezone,
    theme: me.user.theme,
  });
  const savedThemeRef = useRef<Theme>(me.user.theme);
  savedThemeRef.current = me.user.theme;
  const update = useUpdateMe();
  const zones = useMemo(() => timeZones(form.timezone), [form.timezone]);

  // Si el usuario previsualiza otro tema y sale sin guardar, volvemos al tema guardado.
  useEffect(() => () => applyTheme(savedThemeRef.current), []);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    update.reset();
    setForm((f) => ({ ...f, [key]: value }));
  };

  function onThemeChange(nextTheme: Theme) {
    set('theme', nextTheme);
    applyTheme(nextTheme);
  }

  function onDetectTimeZone() {
    const detected = detectBrowserTimeZone();
    if (detected) set('timezone', detected);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (update.isPending) return;
    update.mutate(form);
  }

  const error =
    update.error instanceof ApiRequestError
      ? update.error.message
      : update.error
        ? 'No se pudo guardar.'
        : null;

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <TextField label="Nombre" value={form.name} onChange={(e) => set('name', e.target.value)} />
      {!me.user.demoExpiresAt && <p className="text-sm text-ink-muted">Email: {me.user.email}</p>}
      <Select
        label="Moneda base"
        value={form.baseCurrency}
        options={SUPPORTED_CURRENCIES}
        onChange={(v) => set('baseCurrency', v as typeof form.baseCurrency)}
      />
      <div className="flex flex-col gap-2">
        <Select
          label="Zona horaria"
          value={form.timezone}
          options={zones}
          onChange={(v) => set('timezone', v)}
        />
        {/* En el teléfono el select recorta los nombres largos. */}
        <p aria-hidden className="text-sm break-all text-ink-muted sm:hidden">
          {form.timezone}
        </p>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 self-start px-3"
          onClick={onDetectTimeZone}
        >
          Detectar automáticamente
        </Button>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Tema</legend>
        <div className="flex gap-2">
          {(Object.keys(THEME_LABELS) as Theme[]).map((t) => (
            <label
              key={t}
              className="flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 stock text-sm has-[:checked]:bg-sunken has-[:checked]:text-ink has-[:checked]:ring-2 has-[:checked]:ring-ink"
            >
              <input
                type="radio"
                name="theme"
                value={t}
                checked={form.theme === t}
                onChange={() => onThemeChange(t)}
                className="accent-ink"
              />
              {THEME_LABELS[t]}
            </label>
          ))}
        </div>
      </fieldset>
      <FormError message={error} />
      {update.isSuccess && (
        <StatusNotice variant="saved">
          Cambios guardados.
        </StatusNotice>
      )}
      <Button type="submit" disabled={update.isPending} aria-busy={update.isPending} className="self-start">
        {update.isPending ? 'Guardando…' : 'Guardar cambios'}
      </Button>
    </form>
  );
}

export function ProfilePage() {
  const { data, isError, refetch } = useMe();
  return (
    <>
      <PageHeader title="Perfil">
        Los gastos nuevos usan tu moneda base; los hábitos, tu zona horaria.
      </PageHeader>
      {data ? (
        <div data-hide-fab="" className="flex max-w-xl flex-col gap-6">
          <section aria-label="Cuenta" className="card flex flex-col gap-6 p-6">
            <AvatarField user={data.user} />
            <ProfileForm me={data} />
          </section>
          {data.user.baseCurrency === 'ARS' && <CardPreferences me={data} />}
          <NotificationsSection />
          <DevicesCard timeZone={data.user.timezone} />
          <NotificationPreferencesForm />
        </div>
      ) : isError ? (
        <div className="max-w-xl">
          <QueryError message="No se pudo cargar tu perfil." onRetry={() => void refetch()} />
        </div>
      ) : (
        <LoadingRegion className="card flex max-w-xl flex-col gap-4 p-6">
          <Skeleton className="h-20 w-20 rounded-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </LoadingRegion>
      )}
    </>
  );
}
