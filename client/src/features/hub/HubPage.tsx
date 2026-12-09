import { useAuth } from '../../app/auth/useAuth';
import { PageHeader } from '../../shared/components/PageHeader';

export function HubPage() {
  const { state } = useAuth();
  return (
    <PageHeader title="Resumen">{state.user ? `Hola, ${state.user.name}` : null}</PageHeader>
  );
}
