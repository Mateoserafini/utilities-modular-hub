import { Link, useLocation } from 'react-router';
import { useAuth } from '../../app/auth/useAuth';
import { Button } from '../../core/components/Button';
import { TextField } from '../../core/components/TextField';
import { InviteHint } from '../groups/InviteHint';
import { AuthLayout } from './AuthLayout';
import { DemoButton } from './DemoButton';
import { FormError } from './FormError';
import { GoogleButton } from './GoogleButton';
import { PasswordField } from './PasswordField';
import { useSubmit } from './useSubmit';

export function LoginPage() {
  const { login, loginWithGoogle } = useAuth();
  // El destino pendiente (`from`) viaja entre login y registro.
  const { state } = useLocation();
  const google = useSubmit(async (form) => loginWithGoogle(String(form.get('idToken'))));
  const { error, pending, onSubmit } = useSubmit((form) =>
    login({ email: String(form.get('email')), password: String(form.get('password')) }),
  );
  const hasGoogle = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);

  return (
    <AuthLayout title="Iniciar sesión" homeLink>
      <InviteHint />
      <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        <TextField label="Email" name="email" type="email" autoComplete="email" required />
        <PasswordField
          label="Contraseña"
          name="password"
          autoComplete="current-password"
          required
        />
        <FormError message={error} />
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? 'Entrando…' : 'Entrar'}
        </Button>
        <Link
          to="/forgot-password"
          className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
        >
          ¿Olvidaste tu contraseña?
        </Link>
      </form>
      <GoogleButton
        onCredential={(idToken) => {
          const form = new FormData();
          form.set('idToken', idToken);
          void google.run(form);
        }}
      />
      <FormError message={google.error} />
      {!hasGoogle && (
        <div className="flex items-center gap-3 text-sm text-ink-muted">
          <span className="h-px flex-1 bg-line" />o<span className="h-px flex-1 bg-line" />
        </div>
      )}
      <DemoButton />
      <p className="text-sm text-ink-muted">
        ¿No tenés cuenta?{' '}
        <Link
          to="/register"
          state={state}
          className="font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
        >
          Creá una
        </Link>
      </p>
    </AuthLayout>
  );
}
