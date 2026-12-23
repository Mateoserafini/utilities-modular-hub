import { CircleCheck, NotebookPen, Plus, Wallet, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { Link } from 'react-router';
import { useModuleEnabled } from '../../features/profile/useMe';

const PAGE_CONTROLS = 'main :is(a[href], button, input, select, textarea, summary, label)';

/** True mientras un control de la página queda debajo del botón: flota, pero no tapa. */
function useCoversControl(button: RefObject<HTMLButtonElement | null>) {
  const [covering, setCovering] = useState(false);
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const own = button.current?.getBoundingClientRect();
      if (!own) return;
      setCovering(
        Array.from(document.querySelectorAll(PAGE_CONTROLS)).some((control) => {
          const r = control.getBoundingClientRect();
          return (
            r.left < own.right && r.right > own.left && r.top < own.bottom && r.bottom > own.top
          );
        }),
      );
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(check);
    };
    // Lo que puede poner un control debajo: el scroll, el tamaño de la ventana y el contenido.
    const content = new MutationObserver(schedule);
    content.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      content.disconnect();
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [button]);
  return covering;
}

/** Botón flotante de Mobile: cargar un gasto, recordatorio o marcar hábitos en 1–2 toques. */
export function QuickActions() {
  const expenses = useModuleEnabled('expenses');
  const habits = useModuleEnabled('habits');
  const reminders = useModuleEnabled('reminders');
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const covering = useCoversControl(button);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onKey = (event: KeyboardEvent | globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (!expenses && !habits && !reminders) return null;

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    if (items.length === 0) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  }

  const itemClass =
    'flex h-12 items-center gap-3 rounded-stock px-4 text-sm font-medium text-ink hover:bg-sunken';

  return (
    <div
      data-covering={covering && !open ? '' : undefined}
      className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex flex-col items-end gap-2 lg:hidden data-covering:pointer-events-none data-covering:opacity-0 data-covering:has-[:focus-visible]:pointer-events-auto data-covering:has-[:focus-visible]:opacity-100 [body:has(main_[data-hide-fab])_&]:hidden"
    >
      {open && (
        <>
          <div aria-hidden className="fixed inset-0 -z-10" onClick={() => setOpen(false)} />
          <div
            ref={menuRef}
            role="menu"
            aria-label="Acción rápida"
            onKeyDown={onMenuKeyDown}
            className="flex min-w-52 flex-col card p-1.5"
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
            {reminders && (
              <Link
                role="menuitem"
                to="/reminders?nuevo=1"
                onClick={() => setOpen(false)}
                className={itemClass}
              >
                <NotebookPen aria-hidden size={18} />
                Nuevo recordatorio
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
        className="grid size-14 cursor-pointer place-items-center stock-primary rounded-full"
      >
        {open ? <X aria-hidden size={24} /> : <Plus aria-hidden size={26} />}
      </button>
    </div>
  );
}
