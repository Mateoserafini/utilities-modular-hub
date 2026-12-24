import { Button } from '../../core/components/Button';

/** El error de un bloque del Resumen, sobre su fondo suave y con "Reintentar". */
export function RetryAlert({
  message,
  onRetry,
  className = '',
}: {
  message: string;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={`flex w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-stock bg-danger-soft px-3 py-2 text-sm text-danger ${className}`}
    >
      <p>{message}</p>
      <Button type="button" variant="secondary" className="min-h-11 px-4" onClick={onRetry}>
        Reintentar
      </Button>
    </div>
  );
}
