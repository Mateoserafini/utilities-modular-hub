import { Navigate, Outlet, useLocation } from 'react-router';
import { CheckEmailPage } from '../../features/auth/CheckEmailPage';
import { useAuth } from './useAuth';

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center text-sm text-ink-muted" role="status">
      Cargando…
    </div>
  );
}

export function RequireAuth() {
  const { state } = useAuth();
  const location = useLocation();
  if (state.status === 'loading') return <Splash />;
  if (state.status === 'anonymous')
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  // Sin email verificado no hay Hub: solo la pantalla para revisar el correo.
  if (!state.user.emailVerified) return <CheckEmailPage email={state.user.email} />;
  return <Outlet />;
}

export function PublicOnly() {
  const { state } = useAuth();
  if (state.status === 'loading') return <Splash />;
  if (state.status === 'authenticated') return <Navigate to="/" replace />;
  return <Outlet />;
}
