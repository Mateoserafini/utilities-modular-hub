import { Check, ChevronRight, CircleCheck, Scale, Wallet, X } from 'lucide-react';
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { shiftMonth } from '@hub/shared';
import { useToday } from '../../app/useToday';
import { useMonthlyReport } from '../expenses/report/useMonthlyReport';
import { useHabits } from '../habits/useHabits';
import { useDevices } from '../profile/notifications/device-status';
import { useReminders } from '../reminders/useReminders';
import { hasMovement } from './hasMovement';

interface Modules {
  expenses: boolean;
  habits: boolean;
  reminders: boolean;
  payments: boolean;
}

const storageKey = (userId: string) => `hub:first-steps-closed:${userId}`;

/** Con el almacenamiento bloqueado, el cierre dura lo que dure la pantalla. */
function wasClosed(userId: string): boolean {
  try {
    return window.localStorage.getItem(storageKey(userId)) !== null;
  } catch {
    return false;
  }
}

function rememberClosed(userId: string): void {
  try {
    window.localStorage.setItem(storageKey(userId), '1');
  } catch {
    // Sin almacenamiento no hay dónde recordarlo.
  }
}

const action = 'stock inline-flex min-h-11 items-center px-4 text-sm font-semibold';

function Card({
  title,
  subtitle,
  closeLabel,
  onClose,
  children,
}: {
  title: string;
  subtitle: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}) {
  function close(event: MouseEvent<HTMLButtonElement>) {
    // La tarjeta desaparece con el foco adentro: pasa al contenido.
    const main = event.currentTarget.closest('main');
    main?.setAttribute('tabindex', '-1');
    main?.focus();
    onClose();
  }
  return (
    <section aria-label={title} className="card flex min-w-0 flex-col gap-3 p-5 sm:p-7">
      {/* En el celular, los controles de ancho completo dejan libre la columna del "+". */}
      <div className="flex items-start justify-between gap-3 max-lg:pr-12">
        <div>
          <h2 className="text-lg">{title}</h2>
          <p className="text-sm text-ink-muted tabular-nums">{subtitle}</p>
        </div>
        <button
          type="button"
          aria-label={closeLabel}
          onClick={close}
          className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-stock text-ink-muted hover:bg-sunken hover:text-ink"
        >
          <X aria-hidden size={20} />
        </button>
      </div>
      {children}
    </section>
  );
}

function DemoTips({ modules, onClose }: { modules: Modules; onClose: () => void }) {
  const tips = [
    modules.habits && {
      to: '/habits',
      text: 'Marcá un hábito acá arriba y mirá la racha',
      Icon: CircleCheck,
    },
    modules.expenses && {
      to: '/expenses?nuevo=1',
      text: 'Anotá un gasto en dólares y mirá el precio en pesos',
      Icon: Wallet,
    },
    modules.payments && {
      to: '/payments',
      text: 'Compará contado y cuotas en Cómo pagar',
      Icon: Scale,
    },
  ].filter((tip) => tip !== false);
  if (tips.length === 0) return null;
  return (
    <Card
      title="Probá la demo"
      subtitle={
        tips.length === 3 ? 'Tres cosas para ver cómo funciona.' : 'Para ver cómo funciona.'
      }
      closeLabel="Cerrar las sugerencias"
      onClose={onClose}
    >
      <ul className="flex flex-col divide-y divide-dashed divide-line border-t border-dashed border-line">
        {tips.map((tip) => (
          <li key={tip.to} className="max-lg:pr-12">
            <Link
              to={tip.to}
              className="-mx-2 flex min-h-13 items-center gap-3 rounded-stock px-2 py-2 text-base transition-colors hover:bg-sunken"
            >
              <tip.Icon aria-hidden size={18} className="shrink-0 text-ink-muted" />
              <span className="min-w-0 flex-1">{tip.text}</span>
              <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

interface StepsProps {
  userId: string;
  modules: Modules;
  onClose: () => void;
}

/** `movement` es `undefined` mientras no se sabe. */
function StepList({ userId, modules, onClose, movement }: StepsProps & { movement?: boolean }) {
  const habits = useHabits();
  const reminders = useReminders(modules.reminders);
  const devices = useDevices();

  const somethingToday =
    (modules.habits && !habits.data) || (modules.reminders && !reminders.data)
      ? undefined
      : (modules.habits && habits.data!.length > 0) ||
        (modules.reminders && reminders.data!.reminders.length > 0);

  const steps = [
    modules.expenses && {
      title: 'Anotá un gasto',
      done: movement,
      actions: [{ to: '/expenses?nuevo=1', label: 'Anotar gasto' }],
    },
    (modules.habits || modules.reminders) && {
      title: 'Creá un hábito o un recordatorio',
      done: somethingToday,
      hint: 'Aparecen acá arriba, en Hoy.',
      actions: [
        ...(modules.habits ? [{ to: '/habits', label: 'Crear hábito' }] : []),
        ...(modules.reminders ? [{ to: '/reminders?nuevo=1', label: 'Crear recordatorio' }] : []),
      ],
    },
    {
      title: 'Activá los avisos',
      done: devices.data && devices.data.length > 0,
      hint: 'Para que te avise a la hora. En iPhone, primero instalá la app.',
      actions: [{ to: '/profile', label: 'Ir a Perfil' }],
    },
  ].filter((step) => step !== false);

  // Solo se muestra cuando se sabe todo: a quien ya usa la app no le aparece ni un instante.
  const known = steps.every((step) => step.done !== undefined);
  const done = steps.filter((step) => step.done).length;
  const complete = known && done === steps.length;
  useEffect(() => {
    if (complete) rememberClosed(userId);
  }, [complete, userId]);
  if (!known || complete) return null;

  return (
    <Card
      title="Primeros pasos"
      subtitle={`${done} de ${steps.length} · se tildan solos`}
      closeLabel="Cerrar Primeros pasos"
      onClose={onClose}
    >
      <ul className="flex flex-col">
        {steps.map((step) => (
          <li key={step.title} className="flex gap-3 border-t border-dashed border-line py-3">
            <span
              aria-hidden
              className={`grid size-6 shrink-0 place-items-center rounded-full ${
                step.done ? 'bg-accent text-on-accent' : 'border-2 border-ink-muted'
              }`}
            >
              {step.done && <Check size={14} strokeWidth={3} />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className={`font-semibold ${step.done ? 'text-ink-muted line-through' : ''}`}>
                {step.title}
                <span className="sr-only">{step.done ? ' (hecho)' : ' (pendiente)'}</span>
              </span>
              {!step.done && (
                <>
                  {step.hint && <span className="text-sm text-ink-muted">{step.hint}</span>}
                  <span className="mt-2 mb-1 flex flex-wrap gap-3">
                    {step.actions.map((a) => (
                      <Link key={a.to} to={a.to} className={action}>
                        {a.label}
                      </Link>
                    ))}
                  </span>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * No hay un pedido de "¿tiene algún movimiento?": se miran los resúmenes de este mes (que la pantalla
 * ya pide) y del anterior. El árbol no cambia al llegar los datos: remontar los pasos volvería a
 * pedir lo que falló.
 */
function Steps(props: StepsProps) {
  const month = useToday().slice(0, 7);
  const reports = [useMonthlyReport(month), useMonthlyReport(shiftMonth(month, -1))];
  const found = reports.some((r) => r.data && hasMovement(r.data));
  const known = found || reports.every((r) => r.data);
  return <StepList {...props} movement={known ? found : undefined} />;
}

/** "Primeros pasos" (o las sugerencias de la demo), hasta completarlos o cerrarlos. */
export function FirstSteps({
  userId,
  demo,
  modules,
}: {
  userId: string;
  demo: boolean;
  modules: Modules;
}) {
  const [closed, setClosed] = useState(() => wasClosed(userId));
  if (closed) return null;
  const onClose = () => {
    setClosed(true);
    rememberClosed(userId);
  };
  if (demo) return <DemoTips modules={modules} onClose={onClose} />;
  if (!modules.expenses && !modules.habits && !modules.reminders) return null;
  const Component = modules.expenses ? Steps : StepList;
  return <Component userId={userId} modules={modules} onClose={onClose} />;
}
