import { useLocation } from 'react-router';
import { StatusNotice } from '../../core/components/StatusNotice';

/** En login y registro: por qué se llegó acá desde un link de invitación. */
export function InviteHint() {
  const { state } = useLocation();
  const from = (state as { from?: unknown } | null)?.from;
  if (typeof from !== 'string' || !from.startsWith('/groups/join')) return null;
  return (
    <StatusNotice variant="hint">
      Te invitaron a un grupo: iniciá sesión o creá tu cuenta para ver la invitación.
    </StatusNotice>
  );
}
