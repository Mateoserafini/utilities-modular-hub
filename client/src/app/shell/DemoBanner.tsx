import { useNavigate } from 'react-router';
import { Button } from '../../core/components/Button';
import { useAuth } from '../auth/useAuth';

const HOUR_MS = 3_600_000;

/** CU-19: aviso fijo en cuentas demo. "Crear cuenta" cierra la demo y empieza un registro de cero. */
export function DemoBanner() {
  const { state, logout } = useAuth();
  const navigate = useNavigate();
  const expiresAt = state.user?.demoExpiresAt;
  if (!expiresAt) return null;
  const hours = Math.max(1, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / HOUR_MS));

  return (
    <section
      aria-label="Cuenta demo"
      className="sticky top-0 z-30 col-span-full flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-dashed border-edge bg-sunken px-4 py-2 text-sm"
    >
      <p>
        Cuenta demo: se borra en {hours} {hours === 1 ? 'hora' : 'horas'}.
      </p>
      <Button
        type="button"
        variant="secondary"
        className="min-h-11"
        onClick={() => void logout().then(() => navigate('/register'))}
      >
        Crear cuenta
      </Button>
    </section>
  );
}
