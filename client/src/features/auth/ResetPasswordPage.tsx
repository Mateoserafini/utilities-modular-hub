import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { resetPasswordInputSchema } from '@hub/shared';
import { Button } from '../../core/components/Button';
import { TextField } from '../../core/components/TextField';
import { resetPassword } from './api';
import { AuthLayout } from './AuthLayout';
import { FormError } from './FormError';
import { useSubmit } from './useSubmit';

const INVALID_LINK =
  'El link para restablecer la contraseña no es válido o venció. Pedí uno nuevo.';

const linkClass =
  'inline-flex min-h-12 items-center justify-center gap-2 px-5 text-sm font-semibold stock-primary';

/** Destino del link del mail: pública y accesible con o sin sesión. */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [done, setDone] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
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
    setDone(await resetPassword(input.data));
  });

  const failure = error ?? localError ?? (token ? null : INVALID_LINK);
  // Sin token o con un link que el server rechazó (400): no hay nada que reintentar con este link.
  const linkRejected = !token || errorCode === 'INVALID_TOKEN';

  if (done) {
    return (
      <AuthLayout title="Contraseña nueva">
        <p role="status" className="font-semibold text-positive">
          {done}
        </p>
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
          <TextField
            label="Contraseña nueva"
            name="password"
            type="password"
            autoComplete="new-password"
            hint="Mínimo 8 caracteres."
            required
          />
          <TextField
            label="Repetir contraseña"
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
          />
          <FormError message={failure} />
          <Button type="submit" disabled={pending}>
            Guardar contraseña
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
