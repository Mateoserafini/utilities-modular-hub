import { Navigate, Outlet, useLocation } from 'react-router';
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
  return <Outlet />;
}

export function PublicOnly() {
  const { state } = useAuth();
  if (state.status === 'loading') return <Splash />;
  if (state.status === 'authenticated') return <Navigate to="/" replace />;
  return <Outlet />;
}
