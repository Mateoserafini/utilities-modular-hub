import { useState } from 'react';
import { Link } from 'react-router';
import { resetTokenTtlText } from '@hub/shared';
import { Button } from '../../core/components/Button';
import { TextField } from '../../core/components/TextField';
import { forgotPassword } from './api';
import { AuthLayout } from './AuthLayout';
import { FormError } from './FormError';
import { useSubmit } from './useSubmit';
import { StatusNotice } from '../../core/components/StatusNotice';

/** Pública y accesible con o sin sesión. Muestra el mismo mensaje del server exista o no la cuenta. */
export function ForgotPasswordPage() {
  const [message, setMessage] = useState<string | null>(null);
  const { error, pending, onSubmit } = useSubmit(async (form) => {
    // Al reenviar se borra el aviso anterior: si el pedido falla, solo debe verse el error nuevo.
    setMessage(null);
    setMessage(await forgotPassword(String(form.get('email'))));
  });

  return (
    <AuthLayout title="Recuperar contraseña">
      <p className="text-ink-muted">
        Ingresá tu email y te mandamos un link para elegir una contraseña nueva. Vence en{' '}
        {resetTokenTtlText()}.
      </p>
      <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
        <TextField label="Email" name="email" type="email" autoComplete="email" required />
        {message && (
          <StatusNotice variant="saved">
            {message}
          </StatusNotice>
        )}
        <FormError message={error} />
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? 'Enviando…' : 'Enviar link'}
        </Button>
      </form>
      <p className="text-sm text-ink-muted">
        <Link
          to="/login"
          className="font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
        >
          Volver a iniciar sesión
        </Link>
      </p>
    </AuthLayout>
  );
}
