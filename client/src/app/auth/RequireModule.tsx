import { Navigate, Outlet } from 'react-router';
import type { ModuleKey } from '@hub/shared';
import { LoadingRegion, Skeleton } from '../../core/components/Skeleton';
import { useMe, useModuleEnabled } from '../../features/profile/useMe';

export function RequireModule({ module }: { module: ModuleKey }) {
  // `isFetched` y no `isLoading`: tras un error, un reintento no vuelve a tapar la página.
  const { isFetched } = useMe();
  const enabled = useModuleEnabled(module);
  if (!isFetched) {
    return (
      <LoadingRegion className="card flex max-w-4xl flex-col gap-3 p-5">
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </LoadingRegion>
    );
  }
  return enabled ? <Outlet /> : <Navigate to="/modules" replace />;
}
