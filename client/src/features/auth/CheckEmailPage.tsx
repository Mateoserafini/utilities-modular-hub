import { useEffect, useState } from 'react';
import { useAuth } from '../../app/auth/useAuth';
import { ApiRequestError, refreshSession } from '../../core/api/http';
import { Button } from '../../core/components/Button';
import { resendVerification } from './api';
import { AuthLayout } from './AuthLayout';
import { FormError } from './FormError';
import { StatusNotice } from '../../core/components/StatusNotice';

const COOLDOWN_SECONDS = 60;
const CHECK_FAILED = 'No se pudo comprobar tu sesión. Probá de nuevo.';
const UNEXPECTED_ERROR = 'Ocurrió un error inesperado.';

function formatWait(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Lo único que ve una cuenta con el email sin verificar, en lugar del Hub. */
export function CheckEmailPage({ email }: { email: string }) {
  const { logout, updateUser } = useAuth();
  const [sent, setSent] = useState(false);
  const [notVerified, setNotVerified] = useState(false);
  const [resendPending, setResendPending] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);
  const [checkPending, setCheckPending] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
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

  async function resend() {
    setSent(false);
    setNotVerified(false);
    setResendError(null);
    setResendPending(true);
    try {
      await resendVerification();
      wait(COOLDOWN_SECONDS);
      setSent(true);
    } catch (err) {
      if (err instanceof ApiRequestError && err.retryAfterSeconds !== undefined) {
        wait(err.retryAfterSeconds);
      }
      setResendError(err instanceof ApiRequestError ? err.message : UNEXPECTED_ERROR);
    } finally {
      setResendPending(false);
    }
  }

  // /users/me responde 403 a una cuenta sin verificar: la sesión se relee con el refresh.
  async function checkVerified() {
    setSent(false);
    setNotVerified(false);
    setCheckError(null);
    setCheckPending(true);
    try {
      const session = await refreshSession();
      if (!session) setCheckError(CHECK_FAILED);
      else if (session.user.emailVerified) updateUser(session.user);
      else setNotVerified(true);
    } finally {
      setCheckPending(false);
    }
  }

  return (
    <AuthLayout title="Revisá tu correo">
      <div className="flex flex-col gap-3 text-ink-muted">
        <p>Te mandamos un link para verificar tu cuenta a</p>
        <p className="font-semibold break-all text-ink">{email}</p>
        <p>Abrilo desde ese correo para entrar al Hub. El link vence en 1 hora.</p>
      </div>
      {sent && (
        <StatusNotice variant="saved">
          Listo, te enviamos un email nuevo.
        </StatusNotice>
      )}
      {notVerified && (
        <StatusNotice variant="hint" className="font-semibold">
          Todavía no verificaste tu email. Abrí el link del mail.
        </StatusNotice>
      )}
      <FormError message={resendError ?? checkError} />
      <div className="flex flex-col gap-3">
        <Button type="button" disabled={checkPending} onClick={() => void checkVerified()}>
          Ya verifiqué
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={resendPending || secondsLeft > 0}
          onClick={() => void resend()}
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
