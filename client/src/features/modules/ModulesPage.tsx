import type { ModuleKey } from '@hub/shared';
import { CircleCheck, HandCoins, NotebookPen, Scale, Users, Wallet, type LucideIcon } from 'lucide-react';
import { ApiRequestError } from '../../core/api/http';
import { PageHeader } from '../../core/components/PageHeader';
import { LoadingRegion, QueryError, Skeleton } from '../../core/components/Skeleton';
import { Switch } from '../../core/components/Switch';
import { FormError } from '../auth/FormError';
import { useMe, useToggleModule } from '../profile/useMe';

const MODULES: { key: ModuleKey; label: string; description: string; icon: LucideIcon }[] = [
  {
    key: 'expenses',
    label: 'Gastos',
    description: 'Ingresos, gastos, categorías y reportes mensuales.',
    icon: Wallet,
  },
  {
    key: 'habits',
    label: 'Hábitos',
    description: 'Check-in diario y rachas.',
    icon: CircleCheck,
  },
  {
    key: 'reminders',
    label: 'Recordatorios',
    description: 'Anotá cosas con fecha y rutinas que se repiten.',
    icon: NotebookPen,
  },
  {
    key: 'groups',
    label: 'Grupos',
    description: 'Gastos compartidos con otras personas y quién le debe a quién.',
    icon: HandCoins,
  },
  {
    key: 'splits',
    label: 'Dividir gastos',
    description: 'Calculá quién le debe a quién en un gasto compartido.',
    icon: Users,
  },
  {
    key: 'payments',
    label: 'Cómo pagar',
    description: 'Compará contado y cuotas para ver cuál te conviene.',
    icon: Scale,
  },
];

export function ModulesPage() {
  const { data, isPending, isError, refetch } = useMe();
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
      {isPending && !data ? (
        <LoadingRegion className="card flex max-w-xl flex-col gap-3 p-5">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </LoadingRegion>
      ) : isError && !data ? (
        <div className="max-w-xl">
          <QueryError message="No se pudieron cargar los módulos." onRetry={() => void refetch()} />
        </div>
      ) : (
        <div data-hide-fab="" className="max-w-xl divide-y divide-line card px-4">
          {MODULES.map(({ key, label, description, icon: Icon }) => (
            <div key={key} className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-stock bg-sunken text-ink-muted">
                <Icon aria-hidden size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <Switch
                  label={label}
                  description={description}
                  checked={data?.modules.find((m) => m.key === key)?.enabled ?? true}
                  disabled={!data || toggle.isPending}
                  onChange={(enabled) => toggle.mutate({ key, enabled })}
                />
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="mt-4 max-w-xl">
        <FormError message={error} />
      </div>
    </>
  );
}
