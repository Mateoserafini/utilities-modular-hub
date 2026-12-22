import { Link, useLocation } from 'react-router';
import { useAuth } from '../../app/auth/useAuth';
import { Button } from '../../core/components/Button';
import { TextField } from '../../core/components/TextField';
import { InviteHint } from '../groups/InviteHint';
import { AuthLayout } from './AuthLayout';
import { FormError } from './FormError';
import { GoogleButton } from './GoogleButton';
import { PasswordField } from './PasswordField';
import { useSubmit } from './useSubmit';

export function RegisterPage() {
  const { register, loginWithGoogle } = useAuth();
  // El destino pendiente (`from`) viaja entre login y registro.
  const { state } = useLocation();
  const google = useSubmit(async (form) => loginWithGoogle(String(form.get('idToken'))));
  const { error, pending, onSubmit } = useSubmit((form) =>
    register({
      name: String(form.get('name')),
      email: String(form.get('email')),
      password: String(form.get('password')),
    }),
  );

  return (
    <AuthLayout title="Crear cuenta" homeLink>
      <InviteHint />
      <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        <TextField label="Nombre" name="name" autoComplete="name" required />
        <TextField label="Email" name="email" type="email" autoComplete="email" required />
        <PasswordField
          label="Contraseña"
          name="password"
          autoComplete="new-password"
          hint="Mínimo 8 caracteres."
          required
        />
        <FormError message={error} />
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? 'Creando cuenta…' : 'Crear cuenta'}
        </Button>
      </form>
      <GoogleButton
        onCredential={(idToken) => {
          const form = new FormData();
          form.set('idToken', idToken);
          void google.run(form);
        }}
      />
      <FormError message={google.error} />
      <p className="text-sm text-ink-muted">
        ¿Ya tenés cuenta?{' '}
        <Link
          to="/login"
          state={state}
          className="font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
        >
          Iniciá sesión
        </Link>
      </p>
    </AuthLayout>
  );
}
