import { CircleCheck, NotebookPen, Scale, Users, Wallet, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { DemoButton } from '../auth/DemoButton';

const ctaHeroPrimary =
  'stock-ink inline-flex min-h-12 items-center justify-center px-6 text-sm font-semibold';
const ctaSecondary =
  'stock inline-flex min-h-12 items-center justify-center px-6 text-sm font-semibold text-ink';
const textLink =
  'inline-flex min-h-12 items-center text-sm font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2';

interface LandingModule {
  name: string;
  text: string;
  icon: LucideIcon;
}

const PERSISTENT_MODULES: readonly LandingModule[] = [
  {
    name: 'Gastos',
    icon: Wallet,
    text: 'Anotá ingresos y gastos en pesos o en dólares, con los impuestos de la tarjeta incluidos. Ordenalos en categorías propias y mirá el resumen del mes: cuánto entró, cuánto salió y en qué.',
  },
  {
    name: 'Hábitos',
    icon: CircleCheck,
    text: 'Armá tus hábitos para todos los días o solo para los días que elijas. Tildalos con un toque y mirá cómo crece tu racha.',
  },
  {
    name: 'Recordatorios',
    icon: NotebookPen,
    text: 'Guardá cosas con fecha, como el turno del médico, y rutinas que se repiten, como pagar el alquiler. Las ves ordenadas en vencidos, hoy y próximos, y te avisan por notificación cuando llega la hora.',
  },
];

const CALCULATOR_MODULES: readonly LandingModule[] = [
  {
    name: 'Dividir gastos',
    icon: Users,
    text: 'Cargá quién puso cuánto y la app calcula cuánto le toca a cada uno y quién le paga a quién, con la menor cantidad de pagos. Después copiás el mensaje para pasárselo al grupo.',
  },
  {
    name: 'Cómo pagar',
    icon: Scale,
    text: 'Compará pagar en efectivo, por transferencia o en cuotas según lo que rinde tu plata (o la inflación que esperás), y mirá cuál te sale más barato de verdad.',
  },
];

const TRUST: readonly string[] = [
  'Cada cuenta ve solo sus propios datos.',
  'Verificamos tu email al registrarte.',
  'Entrá con email y contraseña o con tu cuenta de Google.',
  'Si te olvidás la contraseña, la recuperás por email.',
  'Dividir gastos y Cómo pagar son calculadoras: no guardan nada de lo que cargás.',
];

export function LandingPage() {
  return (
    <div className="min-h-dvh overflow-x-clip">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-5 sm:px-8">
        <p className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
          <img src="/icon.svg" alt="" className="size-8" />
          Utilities Hub
        </p>
        <nav aria-label="Accesos rápidos" className="hidden items-center gap-4 sm:flex">
          <Link to="/login" className={textLink}>
            Iniciar sesión
          </Link>
          <Link
            to="/register"
            className="stock-primary inline-flex min-h-11 items-center justify-center px-5 text-sm font-semibold"
          >
            Crear cuenta
          </Link>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-col gap-16 px-4 pb-16 sm:px-8">
        <section aria-label="Inicio" className="pear-sheet px-6 pt-10 sm:px-10 sm:pt-14">
          <h1 className="max-w-[18ch] text-[clamp(2.1rem,8vw,3.6rem)] leading-[1.02]">
            Tu plata, tus hábitos y tus pendientes en un solo lugar.
          </h1>
          <p className="mt-5 max-w-prose text-base sm:text-lg">
            Utilities Hub reúne herramientas simples para el día a día: llevá tus gastos, armá
            rutinas, anotá lo que no te querés olvidar y hacé las cuentas antes de pagar. Funciona
            en la compu y en el celular.
          </p>
          <div className="mt-8 flex flex-wrap items-start gap-4 pb-6">
            <Link to="/register" className={ctaHeroPrimary}>
              Crear cuenta
            </Link>
            <Link to="/login" className={ctaSecondary}>
              Iniciar sesión
            </Link>
            <DemoButton />
          </div>
        </section>

        <section aria-labelledby="landing-modules" className="flex flex-col gap-6">
          <h2 id="landing-modules" className="text-2xl sm:text-3xl">
            Qué podés hacer
          </h2>
          <ul className="grid gap-5 md:grid-cols-3">
            {PERSISTENT_MODULES.map(({ name, text, icon: Icon }) => (
              <li key={name} className="card flex min-w-0 flex-col gap-3 p-6">
                <span className="grid size-10 place-items-center rounded-stock bg-sunken text-ink">
                  <Icon aria-hidden size={20} />
                </span>
                <h3 className="text-xl">{name}</h3>
                <p className="text-base text-ink-muted">{text}</p>
              </li>
            ))}
          </ul>
          <ul className="grid gap-5 sm:grid-cols-2">
            {CALCULATOR_MODULES.map(({ name, text, icon: Icon }) => (
              <li key={name} className="card flex min-w-0 flex-col gap-3 p-6">
                <span className="grid size-10 place-items-center rounded-stock bg-sunken text-ink">
                  <Icon aria-hidden size={20} />
                </span>
                <h3 className="text-xl">{name}</h3>
                <p className="text-base text-ink-muted">{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="landing-mobile" className="card flex flex-col gap-4 p-6 sm:p-8">
          <h2 id="landing-mobile" className="text-2xl sm:text-3xl">
            Usala en el celular
          </h2>
          <p className="max-w-prose text-base text-ink-muted">
            No hace falta bajarla de ninguna tienda: se instala desde el navegador y queda como una
            app más, a pantalla completa.
          </p>
          <ul className="flex flex-col gap-3 text-base">
            <li>
              <strong>iPhone:</strong> abrí el sitio en Safari, tocá Compartir y elegí «Agregar a
              pantalla de inicio».
            </li>
            <li>
              <strong>Android:</strong> abrí el sitio en Chrome, tocá el menú y elegí «Instalar
              app».
            </li>
          </ul>
          <p className="max-w-prose text-sm text-ink-muted">
            Sin internet la app abre, pero no carga ni guarda datos.
          </p>
        </section>

        <section aria-labelledby="landing-trust" className="flex flex-col gap-4">
          <h2 id="landing-trust" className="text-2xl sm:text-3xl">
            Tus datos son tuyos
          </h2>
          <ul className="flex max-w-prose list-disc flex-col gap-2 pl-5 text-base">
            {TRUST.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-6 px-4 py-4 sm:px-8">
          <p className="text-sm text-ink-muted">Utilities Hub</p>
          <nav aria-label="Cuenta" className="flex flex-wrap gap-x-6">
            <Link to="/register" className={textLink}>
              Crear cuenta
            </Link>
            <Link to="/login" className={textLink}>
              Iniciar sesión
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
