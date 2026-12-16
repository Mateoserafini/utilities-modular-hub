import { Link } from 'react-router';
import { useAuth } from '../../app/auth/useAuth';
import { Button } from '../../core/components/Button';
import { TextField } from '../../core/components/TextField';
import { AuthLayout } from './AuthLayout';
import { FormError } from './FormError';
import { DemoButton } from './DemoButton';
import { GoogleButton } from './GoogleButton';
import { useSubmit } from './useSubmit';

export function LoginPage() {
  const { login, loginWithGoogle } = useAuth();
  const google = useSubmit(async (form) => loginWithGoogle(String(form.get('idToken'))));
  const { error, pending, onSubmit } = useSubmit((form) =>
    login({ email: String(form.get('email')), password: String(form.get('password')) }),
  );

  return (
    <AuthLayout title="Iniciar sesión" homeLink>
      <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        <TextField label="Email" name="email" type="email" autoComplete="email" required />
        <TextField
          label="Contraseña"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <FormError message={error} />
        <Button type="submit" disabled={pending}>
          Entrar
        </Button>
        <Link
          to="/forgot-password"
          className="text-sm font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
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
      <DemoButton />
      <p className="text-sm text-ink-muted">
        ¿No tenés cuenta?{' '}
        <Link
          to="/register"
          className="font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
        >
          Creá una
        </Link>
      </p>
    </AuthLayout>
  );
}
