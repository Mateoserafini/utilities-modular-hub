import type { ReactNode } from 'react';
import { useAuth } from '../../app/auth/useAuth';
import { CreateAccountButton } from '../../app/shell/CreateAccountButton';
import { PageHeader } from '../../core/components/PageHeader';

/** Las cuentas demo no usan Grupos: se explica y no se monta nada que pida datos. */
export function DemoGate({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  if (!state.user?.demoExpiresAt) return children;
  return (
    <>
      <PageHeader title="Grupos" />
      <div className="card flex max-w-xl flex-col items-start gap-3 p-6">
        <h2 className="text-xl">No disponible en la cuenta demo</h2>
        <p className="text-base text-ink-muted">
          Los grupos se comparten con otras personas: para usarlos necesitás tu propia cuenta.
        </p>
        <CreateAccountButton variant="primary" />
      </div>
    </>
  );
}
