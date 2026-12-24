import { DEMO_DURATION_HOURS } from '@hub/shared';
import { useAuth } from '../auth/useAuth';
import { CreateAccountButton } from './CreateAccountButton';

const HOUR_MS = 3_600_000;

/** CU-19: aviso fijo en cuentas demo. */
export function DemoBanner() {
  const { state } = useAuth();
  const expiresAt = state.user?.demoExpiresAt;
  if (!expiresAt) return null;
  const left = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / HOUR_MS);
  // El reloj del visitante puede atrasar respecto del server: nunca más que la duración de la demo.
  const hours = Math.min(DEMO_DURATION_HOURS, Math.max(1, left));

  return (
    <section
      aria-label="Cuenta demo"
      className="flex items-center justify-between gap-3 border-b border-dashed border-edge bg-sunken px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm lg:min-h-14"
    >
      <p className="min-w-0">
        Cuenta demo: se borra en {hours} {hours === 1 ? 'hora' : 'horas'}.
      </p>
      <CreateAccountButton className="min-h-10 shrink-0 px-3 text-xs sm:min-h-11 sm:px-4 sm:text-sm" />
    </section>
  );
}
