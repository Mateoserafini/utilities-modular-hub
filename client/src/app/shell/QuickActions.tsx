import { CircleCheck, Plus, Wallet, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useModuleEnabled } from '../../features/profile/useMe';

/** Botón flotante de Mobile: cargar un gasto o marcar hábitos en 1–2 toques desde cualquier pantalla. */
export function QuickActions() {
  const expenses = useModuleEnabled('expenses');
  const habits = useModuleEnabled('habits');
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (!expenses && !habits) return null;
  const itemClass =
    'flex h-12 items-center gap-3 rounded-lg px-4 text-sm font-medium text-ink hover:bg-sunken';

  return (
    <div className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex flex-col items-end gap-2 lg:hidden [body:has(main_form)_&]:hidden">
      {open && (
        <>
          <div aria-hidden className="fixed inset-0 -z-10" onClick={() => setOpen(false)} />
          <div
            role="menu"
            aria-label="Acción rápida"
            className="flex min-w-52 flex-col rounded-xl bg-surface p-1 shadow-xl"
          >
            {expenses && (
              <Link
                role="menuitem"
                to="/expenses?nuevo=1"
                onClick={() => setOpen(false)}
                className={itemClass}
              >
                <Wallet aria-hidden size={18} />
                Nuevo movimiento
              </Link>
            )}
            {habits && (
              <Link
                role="menuitem"
                to="/habits"
                onClick={() => setOpen(false)}
                className={itemClass}
              >
                <CircleCheck aria-hidden size={18} />
                Marcar hábitos
              </Link>
            )}
          </div>
        </>
      )}
      <button
        ref={button}
        type="button"
        aria-label="Acción rápida"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="grid size-14 place-items-center rounded-full bg-accent text-on-accent shadow-lg hover:bg-accent-strong active:bg-accent-strong"
      >
        {open ? <X aria-hidden size={24} /> : <Plus aria-hidden size={26} />}
      </button>
    </div>
  );
}
