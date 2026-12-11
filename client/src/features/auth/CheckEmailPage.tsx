import { useEffect, useState } from 'react';
import { useAuth } from '../../app/auth/useAuth';
import { ApiRequestError } from '../../core/api/http';
import { Button } from '../../core/components/Button';
import { resendVerification } from './api';
import { AuthLayout } from './AuthLayout';
import { FormError } from './FormError';
import { useSubmit } from './useSubmit';

const COOLDOWN_SECONDS = 60;

function formatWait(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Lo único que ve una cuenta con el email sin verificar, en lugar del Hub. */
export function CheckEmailPage({ email }: { email: string }) {
  const { logout } = useAuth();
  const [sent, setSent] = useState(false);
  // El server manda la espera de verdad (429 + Retry-After); acá se cuenta desde el registro o el último reenvío.
  const [waitUntil, setWaitUntil] = useState(() => Date.now() + COOLDOWN_SECONDS * 1000);
  const [now, setNow] = useState(() => Date.now());
  const secondsLeft = Math.max(0, Math.ceil((waitUntil - now) / 1000));

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= waitUntil) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [waitUntil]);

  const wait = (seconds: number) => setWaitUntil(Date.now() + seconds * 1000);

  const resend = useSubmit(async () => {
    setSent(false);
    try {
      await resendVerification();
    } catch (err) {
      if (err instanceof ApiRequestError && err.retryAfterSeconds !== undefined) {
        wait(err.retryAfterSeconds);
      }
      throw err;
    }
    wait(COOLDOWN_SECONDS);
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
          disabled={resend.pending || secondsLeft > 0}
          onClick={() => void resend.run(new FormData())}
        >
          {secondsLeft > 0 ? `Reenviar en ${formatWait(secondsLeft)}` : 'Reenviar email'}
        </Button>
        <Button type="button" variant="ghost" onClick={() => void logout()}>
          Cerrar sesión
        </Button>
      </div>
    </AuthLayout>
  );
}
