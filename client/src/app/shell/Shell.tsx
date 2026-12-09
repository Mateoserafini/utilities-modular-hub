import { Menu, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router';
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
        className="absolute inset-y-0 left-0 w-72 max-w-[85%] bg-sunken shadow-xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar menú"
          className="absolute top-4 right-4 grid size-11 place-items-center rounded-lg text-ink-muted hover:bg-surface"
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
      <aside className="sticky top-0 hidden h-dvh border-r border-line bg-sunken lg:block">
        <SidebarContent />
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-canvas px-2 lg:hidden">
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir menú"
          aria-expanded={open}
          className="grid size-11 place-items-center rounded-lg text-ink hover:bg-sunken"
        >
          <Menu aria-hidden size={22} />
        </button>
        <span className="text-base font-semibold tracking-tight">Utilities Hub</span>
      </header>

      {open && <MobileDrawer onClose={close} />}

      <main className="mx-auto w-full max-w-5xl px-4 pt-6 pb-24 lg:px-8 lg:py-10">
        <Outlet />
      </main>
      <QuickActions />
    </div>
  );
}
