import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { resetPasswordInputSchema } from '@hub/shared';
import { useAuth } from '../../app/auth/useAuth';
import { Button } from '../../core/components/Button';
import { resetPassword } from './api';
import { AuthLayout } from './AuthLayout';
import { FormError } from './FormError';
import { PasswordField } from './PasswordField';
import { useSubmit } from './useSubmit';
import { StatusNotice } from '../../core/components/StatusNotice';

const INVALID_LINK =
  'El link para restablecer la contraseña no es válido o venció. Pedí uno nuevo.';

const linkClass =
  'inline-flex min-h-12 items-center justify-center gap-2 px-5 text-sm font-semibold stock-primary';

/** Destino del link del mail: pública y accesible con o sin sesión. */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const [token] = useState(() => params.get('token') ?? '');
  const { state, clearLocalSession } = useAuth();
  const [done, setDone] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  // Sacamos ?token= de la barra de direcciones e historial apenas lo leemos en memoria.
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('token=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const { error, errorCode, pending, onSubmit } = useSubmit(async (form) => {
    setLocalError(null);
    const password = String(form.get('password'));
    if (password !== String(form.get('confirm'))) {
      setLocalError('Las contraseñas no coinciden.');
      return;
    }
    const input = resetPasswordInputSchema.safeParse({ token, password });
    if (!input.success) {
      setLocalError(input.error.issues[0]?.message ?? INVALID_LINK);
      return;
    }
    const message = await resetPassword(input.data);
    // El servidor revocó las sesiones; limpiamos también la sesión local para que "Iniciar sesión" no rebote al Hub.
    if (state.status === 'authenticated') clearLocalSession();
    setDone(message);
  });

  const failure = error ?? localError ?? (token ? null : INVALID_LINK);
  // Sin token o con un link que el server rechazó (400): no hay nada que reintentar con este link.
  const linkRejected = !token || errorCode === 'INVALID_TOKEN';

  if (done) {
    return (
      <AuthLayout title="Contraseña nueva">
        <StatusNotice variant="page">
          {done}
        </StatusNotice>
        <Link to="/login" className={linkClass}>
          Iniciar sesión
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Contraseña nueva">
      {token && (
        <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
          <PasswordField
            label="Contraseña nueva"
            name="password"
            autoComplete="new-password"
            hint="Mínimo 8 caracteres."
            required
          />
          <PasswordField
            label="Repetir contraseña"
            name="confirm"
            autoComplete="new-password"
            required
          />
          <FormError message={failure} />
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {pending ? 'Guardando…' : 'Guardar contraseña'}
          </Button>
        </form>
      )}
      {!token && <FormError message={failure} />}
      {linkRejected && (
        <Link to="/forgot-password" className={linkClass}>
          Pedir un link nuevo
        </Link>
      )}
    </AuthLayout>
  );
}
