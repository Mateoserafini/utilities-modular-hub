import type { ReactNode } from 'react';
import { Button } from './Button';

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-stock bg-sunken ${className}`} />;
}

export function LoadingRegion({
  label = 'Cargando…',
  children,
  className = '',
}: {
  label?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export function QueryError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
      <p>{message}</p>
      <Button type="button" variant="ghost" className="min-h-11 px-3" onClick={onRetry}>
        Reintentar
      </Button>
    </div>
  );
}
