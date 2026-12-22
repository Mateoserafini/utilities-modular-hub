import { useEffect, useLayoutEffect, useRef } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { CheckEmailPage } from '../../features/auth/CheckEmailPage';
import { readPendingInvite, savePendingInvite } from '../../features/groups/pendingInvite';
import { LandingPage } from '../../features/landing/LandingPage';
import { useAuth } from './useAuth';

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center text-sm text-ink-muted" role="status">
      Cargando…
    </div>
  );
}

function safeFrom(state: unknown): string {
  if (!state || typeof state !== 'object' || !('from' in state)) return '/';
  const from = (state as { from?: unknown }).from;
  if (typeof from !== 'string') return '/';
  // Solo rutas internas relativas a la misma app (evita open redirect como "//evil.com").
  if (!from.startsWith('/') || from.startsWith('//') || from.startsWith('/\\')) return '/';
  if (from === '/login' || from === '/register') return '/';
  return from;
}

export function RequireAuth() {
  const { state } = useAuth();
  const location = useLocation();
  // Quien tenía sesión y la cierra (o se le vence) va al login; solo el visitante nuevo ve la landing.
  const hadSession = useRef(false);
  useEffect(() => {
    if (state.status === 'authenticated') hadSession.current = true;
  }, [state.status]);
  // Antes de redirigir a nadie, la invitación abierta queda guardada (CU-22).
  const inviteToken = location.pathname === '/groups/join' ? location.hash.slice(1) : '';
  useLayoutEffect(() => {
    if (inviteToken) savePendingInvite(inviteToken);
  }, [inviteToken]);
  if (state.status === 'loading') return <Splash />;
  if (state.status === 'anonymous') {
    if (location.pathname === '/' && !hadSession.current) return <LandingPage />;
    const from = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }
  // Sin email verificado no hay Hub: solo la pantalla para revisar el correo.
  if (!state.user.emailVerified) return <CheckEmailPage email={state.user.email} />;
  // Quien entró por otro camino (ej. desde el mail) vuelve a su invitación, una sola vez.
  if (location.pathname === '/' && !state.user.demoExpiresAt) {
    const invite = readPendingInvite();
    if (invite && !invite.shown) return <Navigate to="/groups/join" replace />;
  }
  return <Outlet />;
}

export function PublicOnly() {
  const { state } = useAuth();
  const location = useLocation();
  if (state.status === 'loading') return <Splash />;
  if (state.status === 'authenticated') {
    return <Navigate to={safeFrom(location.state)} replace />;
  }
  return <Outlet />;
}
