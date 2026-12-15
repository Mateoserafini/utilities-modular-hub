import type { ModuleKey } from '@hub/shared';
import { PageHeader } from '../../core/components/PageHeader';
import { Switch } from '../../core/components/Switch';
import { FormError } from '../auth/FormError';
import { useMe, useToggleModule } from '../profile/useMe';
import { ApiRequestError } from '../../core/api/http';

const MODULES: { key: ModuleKey; label: string; description: string }[] = [
  {
    key: 'expenses',
    label: 'Gastos',
    description: 'Ingresos, gastos, categorías y reportes mensuales.',
  },
  { key: 'habits', label: 'Hábitos', description: 'Check-in diario y rachas.' },
  {
    key: 'reminders',
    label: 'Recordatorios',
    description: 'Anotá cosas con fecha y rutinas que se repiten.',
  },
  {
    key: 'splits',
    label: 'Dividir gastos',
    description: 'Calculá quién le debe a quién en un gasto compartido.',
  },
  {
    key: 'payments',
    label: 'Cómo pagar',
    description: 'Compará contado y cuotas para ver cuál te conviene.',
  },
];

export function ModulesPage() {
  const { data } = useMe();
  const toggle = useToggleModule();
  const error =
    toggle.error instanceof ApiRequestError
      ? toggle.error.message
      : toggle.error
        ? 'No se pudo guardar.'
        : null;

  return (
    <>
      <PageHeader title="Módulos">
        Desactivar un módulo lo oculta; tus datos se conservan.
      </PageHeader>
      <div className="max-w-xl divide-y divide-line card px-4">
        {MODULES.map(({ key, label, description }) => (
          <Switch
            key={key}
            label={label}
            description={description}
            checked={data?.modules.find((m) => m.key === key)?.enabled ?? true}
            disabled={!data || toggle.isPending}
            onChange={(enabled) => toggle.mutate({ key, enabled })}
          />
        ))}
      </div>
      <div className="mt-4 max-w-xl">
        <FormError message={error} />
      </div>
    </>
  );
}
