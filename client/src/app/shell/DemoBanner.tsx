import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../../core/components/Button';
import { useAuth } from '../auth/useAuth';

const HOUR_MS = 3_600_000;

/** CU-19: aviso fijo en cuentas demo. "Crear cuenta" cierra la demo y empieza un registro de cero. */
export function DemoBanner() {
  const { state, logout } = useAuth();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const lockRef = useRef(false);
  const expiresAt = state.user?.demoExpiresAt;
  if (!expiresAt) return null;
  const hours = Math.max(1, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / HOUR_MS));

  async function onCreateAccount() {
    if (lockRef.current) return;
    lockRef.current = true;
    setPending(true);
    try {
      await logout();
      navigate('/register', { replace: true });
    } finally {
      lockRef.current = false;
      setPending(false);
    }
  }

  return (
    <section
      aria-label="Cuenta demo"
      className="flex items-center justify-between gap-3 border-b border-dashed border-edge bg-sunken px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm lg:min-h-14"
    >
      <p className="min-w-0">
        Cuenta demo: se borra en {hours} {hours === 1 ? 'hora' : 'horas'}.
      </p>
      <Button
        type="button"
        variant="secondary"
        disabled={pending}
        aria-busy={pending}
        className="min-h-10 shrink-0 px-3 text-xs sm:min-h-11 sm:px-4 sm:text-sm"
        onClick={() => void onCreateAccount()}
      >
        {pending ? 'Saliendo…' : 'Crear cuenta'}
      </Button>
    </section>
  );
}
