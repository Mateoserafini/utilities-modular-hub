import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useAuth } from '../../app/auth/useAuth';
import { ApiRequestError, refreshSession } from '../../core/api/http';
import { verifyEmail } from './api';
import { AuthLayout } from './AuthLayout';
import { FormError } from './FormError';
import { StatusNotice } from '../../core/components/StatusNotice';

const INVALID_LINK = 'El link de verificación no es válido o venció. Pedí uno nuevo.';

type Result =
  | { status: 'pending' }
  | { status: 'verified' }
  | { status: 'error'; message: string; code?: string };

const linkClass =
  'inline-flex min-h-12 items-center justify-center gap-2 px-5 text-sm font-semibold stock-primary';

/** Destino del link del mail: funciona con o sin sesión abierta. */
export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const [token] = useState(() => params.get('token') ?? '');
  const { state, updateUser } = useAuth();
  const [result, setResult] = useState<Result>(() =>
    token ? { status: 'pending' } : { status: 'error', message: INVALID_LINK, code: 'INVALID_TOKEN' },
  );
  // El token es de un solo uso: se envía una sola vez aunque el efecto se repita.
  const sent = useRef(false);
  const refreshed = useRef(false);

  // Sacamos ?token= de la barra de direcciones e historial apenas lo leemos en memoria.
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('token=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    verifyEmail(token)
      .then(() => setResult({ status: 'verified' }))
      .catch((err: unknown) =>
        setResult({
          status: 'error',
          message: err instanceof ApiRequestError ? err.message : 'Ocurrió un error inesperado.',
          code: err instanceof ApiRequestError ? err.code : undefined,
        }),
      );
  }, [token]);

  // Con sesión abierta, refrescamos la sesión real en el servidor para confirmar si el token correspondía a esta cuenta.
  useEffect(() => {
    if (
      result.status !== 'verified' ||
      state.status !== 'authenticated' ||
      state.user.emailVerified ||
      refreshed.current
    ) {
      return;
    }
    refreshed.current = true;
    void refreshSession().then((session) => {
      if (session) updateUser(session.user);
    });
  }, [result.status, state, updateUser]);

  const signedIn = state.status === 'authenticated';
  // Solo ante INVALID_TOKEN ocultamos el error si la sesión abierta ya está verificada (no ante errores de red/500).
  const alreadyVerified =
    result.status === 'error' &&
    result.code === 'INVALID_TOKEN' &&
    signedIn &&
    state.user.emailVerified;

  return (
    <AuthLayout title="Verificar email">
      {result.status === 'pending' && <p className="text-ink-muted">Verificando tu email…</p>}
      {result.status === 'verified' && (
        <StatusNotice variant="page">
          ¡Listo! Tu email quedó verificado.
        </StatusNotice>
      )}
      {alreadyVerified && (
        <StatusNotice variant="page">
          Tu email ya está verificado.
        </StatusNotice>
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
