import { Link } from 'react-router';
import { useAuth } from '../../app/auth/useAuth';
import { Button } from '../../shared/components/Button';
import { TextField } from '../../shared/components/TextField';
import { AuthLayout } from './AuthLayout';
import { FormError } from './FormError';
import { useSubmit } from './useSubmit';

export function LoginPage() {
  const { login } = useAuth();
  const { error, pending, onSubmit } = useSubmit((form) =>
    login({ email: String(form.get('email')), password: String(form.get('password')) }),
  );

  return (
    <AuthLayout title="Iniciar sesión">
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
      </form>
      <p className="text-sm text-ink-muted">
        ¿No tenés cuenta?{' '}
        <Link to="/register" className="font-medium text-accent hover:text-accent-strong">
          Creá una
        </Link>
      </p>
    </AuthLayout>
  );
}
