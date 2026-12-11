import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAuth } from '../../app/auth/useAuth';
import { ApiRequestError } from '../../core/api/http';
import { verifyEmail } from './api';
import { AuthLayout } from './AuthLayout';
import { FormError } from './FormError';

const INVALID_LINK = 'El link de verificación no es válido o venció. Pedí uno nuevo.';

type Result = { status: 'pending' } | { status: 'verified' } | { status: 'error'; message: string };

const linkClass =
  'inline-flex min-h-12 items-center justify-center gap-2 px-5 text-sm font-semibold stock-primary';

/** Destino del link del mail: funciona con o sin sesión abierta. */
export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const { state, updateUser } = useAuth();
  const [result, setResult] = useState<Result>(() =>
    token ? { status: 'pending' } : { status: 'error', message: INVALID_LINK },
  );
  // El token es de un solo uso: se envía una sola vez aunque el efecto se repita.
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    verifyEmail(token)
      .then(() => setResult({ status: 'verified' }))
      .catch((err: unknown) =>
        setResult({
          status: 'error',
          message: err instanceof ApiRequestError ? err.message : 'Ocurrió un error inesperado.',
        }),
      );
  }, [token]);

  // Con sesión abierta, el usuario pasa a verificado y desaparece "Revisá tu correo".
  useEffect(() => {
    if (
      result.status === 'verified' &&
      state.status === 'authenticated' &&
      !state.user.emailVerified
    )
      updateUser({ ...state.user, emailVerified: true });
  }, [result.status, state, updateUser]);

  const signedIn = state.status === 'authenticated';
  // Un link ya usado (o vencido) no es un problema si la sesión abierta ya está verificada.
  const alreadyVerified = result.status === 'error' && signedIn && state.user.emailVerified;

  return (
    <AuthLayout title="Verificar email">
      {result.status === 'pending' && <p className="text-ink-muted">Verificando tu email…</p>}
      {result.status === 'verified' && (
        <p role="status" className="font-semibold text-positive">
          ¡Listo! Tu email quedó verificado.
        </p>
      )}
      {alreadyVerified && (
        <p role="status" className="font-semibold text-positive">
          Tu email ya está verificado.
        </p>
      )}
      {result.status === 'error' && !alreadyVerified && <FormError message={result.message} />}
      {result.status !== 'pending' && state.status !== 'loading' && (
        <Link to={signedIn ? '/' : '/login'} className={linkClass}>
          {!signedIn
            ? 'Iniciar sesión'
            : result.status === 'error' && !state.user.emailVerified
              ? 'Pedir un link nuevo'
              : 'Ir al Hub'}
        </Link>
      )}
    </AuthLayout>
  );
}
