import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../../core/components/Button';
import { useAuth } from '../auth/useAuth';

/** CU-19: cierra la cuenta demo y empieza un registro de cero. */
export function CreateAccountButton({
  variant = 'secondary',
  className = '',
}: {
  variant?: 'primary' | 'secondary';
  className?: string;
}) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const lockRef = useRef(false);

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
    <Button
      type="button"
      variant={variant}
      disabled={pending}
      aria-busy={pending}
      className={className}
      onClick={() => void onCreateAccount()}
    >
      {pending ? 'Saliendo…' : 'Crear cuenta'}
    </Button>
  );
}
