import { Navigate, Outlet } from 'react-router';
import type { ModuleKey } from '@hub/shared';
import { useModuleEnabled } from '../../features/profile/useMe';

export function RequireModule({ module }: { module: ModuleKey }) {
  return useModuleEnabled(module) ? <Outlet /> : <Navigate to="/modules" replace />;
}
