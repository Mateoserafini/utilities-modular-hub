import { useState } from 'react';
import { useAuth } from '../../app/auth/useAuth';
import { Button } from '../../core/components/Button';
import { resendVerification } from './api';
import { AuthLayout } from './AuthLayout';
import { FormError } from './FormError';
import { useSubmit } from './useSubmit';

/** Lo único que ve una cuenta con el email sin verificar, en lugar del Hub. */
export function CheckEmailPage({ email }: { email: string }) {
  const { logout } = useAuth();
  const [sent, setSent] = useState(false);
  const resend = useSubmit(async () => {
    setSent(false);
    await resendVerification();
    setSent(true);
  });

  return (
    <AuthLayout title="Revisá tu correo">
      <div className="flex flex-col gap-3 text-ink-muted">
        <p>Te mandamos un link para verificar tu cuenta a</p>
        <p className="font-semibold break-all text-ink">{email}</p>
        <p>Abrilo desde ese correo para entrar al Hub. El link vence en 1 hora.</p>
      </div>
      {sent && (
        <p role="status" className="text-sm font-semibold text-positive">
          Listo, te enviamos un email nuevo.
        </p>
      )}
      <FormError message={resend.error} />
      <div className="flex flex-col gap-3">
        <Button
          type="button"
          disabled={resend.pending}
          onClick={() => void resend.run(new FormData())}
        >
          Reenviar email
        </Button>
        <Button type="button" variant="ghost" onClick={() => void logout()}>
          Cerrar sesión
        </Button>
      </div>
    </AuthLayout>
  );
}
