import { useId, useMemo, useState, type FormEvent } from 'react';
import { SUPPORTED_CURRENCIES, type Me, type Theme, type UpdateMeInput } from '@hub/shared';
import { ApiRequestError } from '../../core/api/http';
import { Button } from '../../core/components/Button';
import { PageHeader } from '../../core/components/PageHeader';
import { TextField } from '../../core/components/TextField';
import { FormError } from '../auth/FormError';
import { AvatarField } from './AvatarField';
import { CardPreferences } from './CardPreferences';
import { NotificationPreferencesForm } from './notifications/NotificationPreferencesForm';
import { NotificationsSection } from './notifications/NotificationsSection';
import { useMe, useUpdateMe } from './useMe';

function timeZones(current: string): string[] {
  const all = Intl.supportedValuesOf('timeZone');
  return all.includes(current) ? all : [current, ...all];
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
  const update = useUpdateMe();
  const zones = useMemo(() => timeZones(me.user.timezone), [me.user.timezone]);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    update.reset();
    setForm((f) => ({ ...f, [key]: value }));
  };

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    update.mutate(form);
  }

  const error =
    update.error instanceof ApiRequestError
      ? update.error.message
      : update.error
        ? 'No se pudo guardar.'
        : null;

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-xl flex-col gap-5">
      <TextField label="Nombre" value={form.name} onChange={(e) => set('name', e.target.value)} />
      {!me.user.demoExpiresAt && <p className="text-sm text-ink-muted">Email: {me.user.email}</p>}
      <Select
        label="Moneda base"
        value={form.baseCurrency}
        options={SUPPORTED_CURRENCIES}
        onChange={(v) => set('baseCurrency', v as typeof form.baseCurrency)}
      />
      <Select
        label="Zona horaria"
        value={form.timezone}
        options={zones}
        onChange={(v) => set('timezone', v)}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Tema</legend>
        <div className="flex gap-2">
          {(Object.keys(THEME_LABELS) as Theme[]).map((t) => (
            <label
              key={t}
              className="flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 stock text-sm has-[:checked]:border-ink has-[:checked]:bg-sunken has-[:checked]:text-ink"
            >
              <input
                type="radio"
                name="theme"
                value={t}
                checked={form.theme === t}
                onChange={() => set('theme', t)}
                className="accent-ink"
              />
              {THEME_LABELS[t]}
            </label>
          ))}
        </div>
      </fieldset>
      <FormError message={error} />
      {update.isSuccess && (
        <p role="status" className="text-sm font-semibold text-positive">
          Cambios guardados.
        </p>
      )}
      <Button type="submit" disabled={update.isPending} className="self-start">
        Guardar cambios
      </Button>
    </form>
  );
}

export function ProfilePage() {
  const { data, isError } = useMe();
  return (
    <>
      <PageHeader title="Perfil">
        Los gastos nuevos usan tu moneda base; los hábitos, tu zona horaria.
      </PageHeader>
      {data ? (
        <>
          <AvatarField user={data.user} />
          <ProfileForm me={data} />
          {data.user.baseCurrency === 'ARS' && <CardPreferences me={data} />}
          <NotificationsSection />
          <NotificationPreferencesForm />
        </>
      ) : (
        <p className="text-sm text-ink-muted" role="status">
          {isError ? 'No se pudo cargar tu perfil.' : 'Cargando…'}
        </p>
      )}
    </>
  );
}
