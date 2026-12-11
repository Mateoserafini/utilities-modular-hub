import { Button } from '../../core/components/Button';
import { useServiceWorkerUpdate } from './useServiceWorkerUpdate';

// Aviso chico de versión nueva. Solo recarga cuando la persona toca "Recargar".
// El service worker existe solo en el build de producción; en dev/test el hook no registra nada.
export function UpdatePrompt() {
  const { needRefresh, update, dismiss } = useServiceWorkerUpdate();

  if (!needRefresh) return null;

  // Arriba y centrado: el FAB móvil vive abajo a la derecha y no debe quedar tapado.
  return (
    <div
      role="status"
      className="stock fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-50 mx-auto flex max-w-md items-center gap-2 p-2 pl-4"
    >
      <p className="flex-1 text-sm font-semibold text-ink">Hay una versión nueva</p>
      <Button className="min-h-11" onClick={update}>
        Recargar
      </Button>
      <Button variant="ghost" className="min-h-11 px-3" onClick={dismiss}>
        Descartar
      </Button>
    </div>
  );
}
