import { Menu, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router';
import { DemoBanner } from './DemoBanner';
import { SidebarContent } from './SidebarContent';
import { QuickActions } from './QuickActions';
import { ThemeSync } from './ThemeSync';

function MobileDrawer({ onClose }: { onClose: () => void }) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    panelRef.current?.querySelector<HTMLElement>('a, button')?.focus();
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
        className="absolute inset-y-0 left-0 w-72 max-w-[85%] rounded-r-card bg-[image:var(--grain)] bg-sunken shadow-card"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar menú"
          className="absolute top-4 right-4 grid size-11 place-items-center rounded-stock text-ink-muted hover:bg-surface"
        >
          <X aria-hidden size={20} />
        </button>
        <SidebarContent onNavigate={onClose} />
      </div>
    </div>
  );
}

export function Shell() {
  const [open, setOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    menuButtonRef.current?.focus();
  };

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <ThemeSync />
      <DemoBanner />
      <aside className="sticky top-0 hidden h-dvh border-r border-dashed border-edge bg-sunken/70 lg:block">
        <SidebarContent />
      </aside>

      <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-dashed border-edge bg-canvas/95 px-2 backdrop-blur lg:hidden">
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir menú"
          aria-expanded={open}
          className="grid size-11 place-items-center rounded-stock text-ink hover:bg-sunken"
        >
          <Menu aria-hidden size={22} />
        </button>
        <span className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <img src="/icon.svg" alt="" className="size-6" />
          Utilities Hub
        </span>
      </header>

      {open && <MobileDrawer onClose={close} />}

      <main className="mx-auto w-full max-w-5xl px-4 pt-8 pb-28 lg:px-10 lg:py-14">
        <Outlet />
      </main>
      <QuickActions />
    </div>
  );
}
