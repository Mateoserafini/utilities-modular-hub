import type { ModuleKey } from '@hub/shared';
import { PageHeader } from '../../shared/components/PageHeader';
import { Switch } from '../../shared/components/Switch';
import { FormError } from '../auth/FormError';
import { useMe, useToggleModule } from '../profile/useMe';
import { ApiRequestError } from '../../shared/api/http';

const MODULES: { key: ModuleKey; label: string; description: string }[] = [
  {
    key: 'expenses',
    label: 'Gastos',
    description: 'Ingresos, gastos, categorías y reportes mensuales.',
  },
  { key: 'habits', label: 'Hábitos', description: 'Check-in diario y rachas.' },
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
      <div className="max-w-xl divide-y divide-line rounded-xl border border-line bg-surface px-4">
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
