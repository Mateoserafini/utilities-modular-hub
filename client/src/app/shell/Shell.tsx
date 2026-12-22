import { Menu, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router';
import { useAuth } from '../auth/useAuth';
import { useRefreshOnNewDay } from '../useToday';
import { DemoBanner } from './DemoBanner';
import { QuickActions } from './QuickActions';
import { SidebarContent } from './SidebarContent';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function MobileDrawer({ onClose }: { onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);

  // Foco inicial solo al montar (independiente de onClose) y bloqueo de scroll del fondo.
  useEffect(() => {
    // En `html`: con su `overflow-x: clip`, el `overflow` de `body` no llega a la ventana.
    const root = document.documentElement;
    const prevOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    panelRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)?.focus();
    return () => {
      root.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (event.shiftKey) {
        if (document.activeElement === first || !panelRef.current.contains(document.activeElement)) {
          event.preventDefault();
          last.focus();
        }
      } else if (
        document.activeElement === last ||
        !panelRef.current.contains(document.activeElement)
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 lg:hidden">
      <div data-testid="drawer-backdrop" className="absolute inset-0 bg-scrim" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Menú"
        className="absolute inset-y-0 left-0 w-72 max-w-[85%] overflow-y-auto rounded-r-card bg-[image:var(--grain)] bg-sunken shadow-card"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar menú"
          className="absolute top-4 right-4 grid size-11 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-surface"
        >
          <X aria-hidden size={20} />
        </button>
        <SidebarContent onNavigate={onClose} />
      </div>
    </div>
  );
}

export function Shell() {
  const { state } = useAuth();
  useRefreshOnNewDay();
  const [open, setOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const isDemo = Boolean(state.user?.demoExpiresAt);
  const close = useCallback(() => {
    setOpen(false);
    menuButtonRef.current?.focus();
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-stock focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-canvas"
      >
        Saltar al contenido
      </a>

      <div className="sticky top-0 z-30">
        <DemoBanner />
        <header className="flex h-16 items-center gap-2 border-b border-dashed border-edge bg-canvas/95 px-2 backdrop-blur lg:hidden">
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Abrir menú"
            aria-expanded={open}
            className="grid size-11 cursor-pointer place-items-center rounded-stock text-ink hover:bg-sunken"
          >
            <Menu aria-hidden size={22} />
          </button>
          <span className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <img src="/icon.svg" alt="" className="size-6" />
            Utilities Hub
          </span>
        </header>
      </div>

      <div className="flex-1 lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
        <aside
          className={`sticky hidden border-r border-dashed border-edge bg-sunken/70 lg:block ${
            isDemo ? 'top-14 h-[calc(100dvh-3.5rem)]' : 'top-0 h-dvh'
          }`}
        >
          <SidebarContent />
        </aside>

        {open && <MobileDrawer onClose={close} />}

        <main
          id="main-content"
          className="mx-auto w-full max-w-5xl px-4 pt-8 pb-28 lg:px-10 lg:py-14"
        >
          <Outlet />
        </main>
      </div>
      <QuickActions />
    </div>
  );
}
