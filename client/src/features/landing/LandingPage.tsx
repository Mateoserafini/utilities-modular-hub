import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { DemoButton } from '../auth/DemoButton';
import { Shot } from './Shot';

const textLink =
  'inline-flex min-h-12 items-center text-sm font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2';
const accountLink =
  'inline-flex min-h-12 flex-1 items-center justify-center rounded-stock px-4 text-sm font-semibold whitespace-nowrap sm:flex-none sm:px-6';
const demoCta = 'min-h-15 px-6 text-lg sm:px-12';

const shotClass = 'mx-auto w-full max-w-[374px] rounded-card shadow-card';
const shotSizes = '(min-width: 406px) 374px, calc(100vw - 32px)';

interface Step {
  title: string;
  text: string;
  visual: ReactNode;
}

const STEPS: readonly Step[] = [
  {
    title: 'Anotá tus gastos',
    text: 'Ingresos y gastos en pesos o en dólares, con los impuestos de la tarjeta incluidos. El resumen del mes muestra cuánto entró, cuánto salió y en qué.',
    visual: (
      <Shot
        name="gastos"
        sizes={shotSizes}
        className={shotClass}
        alt="Resumen del mes en Gastos: balance, ingresos, gastos y gastos por categoría"
      />
    ),
  },
  {
    title: 'Marcá tus hábitos',
    text: 'Para todos los días o los que elijas. Se marcan con un toque. Si te olvidaste, podés marcar días de la última semana y ves tu racha.',
    visual: (
      <Shot
        name="habitos"
        sizes={shotSizes}
        className={shotClass}
        alt="Dos hábitos, Tomar agua y Caminar, con los últimos siete días y su racha"
      />
    ),
  },
  {
    title: 'Recordatorios que te avisan',
    text: 'Anotá con o sin fecha, hacé que se repita y elegí con cuánta anticipación te llega la notificación. Activá los avisos en cada dispositivo; en iPhone, primero instalá la app.',
    visual: (
      <Shot
        name="recordatorio"
        sizes={shotSizes}
        className={shotClass}
        alt="Formulario de un recordatorio con fecha, hora, repetición y aviso"
      />
    ),
  },
  {
    title: 'Compartí gastos en Grupos',
    text: 'Invitá con un link. Los gastos se reparten en partes iguales y ves quién le debe a quién, en pesos y en dólares por separado. Necesitás tu cuenta: la demo no incluye Grupos.',
    visual: (
      <Shot
        name="grupos"
        sizes={shotSizes}
        className={shotClass}
        alt="El grupo Viaje a Bariloche, con lo que te deben en pesos y lo que debés en dólares"
      />
    ),
  },
  {
    title: 'Hacé las cuentas antes de pagar',
    text: 'Dividir gastos calcula quién le paga a quién y te deja copiar el mensaje. Cómo pagar compara contado y cuotas según lo que rinde tu plata. No guardan nada.',
    visual: (
      <div className="mx-auto flex w-full max-w-[374px] flex-col gap-4">
        <figure className="flex flex-col gap-2">
          <figcaption className="text-sm font-semibold">Dividir gastos</figcaption>
          <Shot
            name="dividir"
            sizes={shotSizes}
            className={shotClass}
            alt="Resultado de Dividir gastos: el total, cuánto le toca a cada uno y quién le paga a quién"
          />
        </figure>
        <figure className="flex flex-col gap-2">
          <figcaption className="text-sm font-semibold">Cómo pagar</figcaption>
          <Shot
            name="como-pagar"
            sizes={shotSizes}
            className={shotClass}
            alt="Resultado de Cómo pagar: la opción de 6 cuotas, recomendada, y cuánto ahorrás"
          />
        </figure>
        <p className="text-sm text-ink-muted tabular-nums">
          Ejemplo: $ 100.000 en efectivo o 6 cuotas de $ 18.000, con una tasa anual del 80 %.
        </p>
      </div>
    ),
  },
];

const START: readonly { title: string; text: string }[] = [
  {
    title: 'Probá o creá tu cuenta',
    text: 'Probá la demo sin registrarte, o creá tu cuenta con email o con Google. Con email te pedimos verificarlo. Lo de la demo no pasa a tu cuenta.',
  },
  {
    title: 'Elegí qué usar',
    text: 'En Módulos prendés solo lo que te sirve. Si apagás uno, sus datos quedan guardados.',
  },
  {
    title: 'Sumala al celular',
    text: 'En iPhone: Safari, Compartir, «Agregar a pantalla de inicio». En Android: Chrome, menú, «Instalar app». Sin internet abre, pero no carga ni guarda datos.',
  },
];

const TRUST: readonly string[] = [
  'Tus gastos, hábitos y recordatorios los ve solo tu cuenta.',
  'En Grupos, quienes están en el grupo comparten sus gastos, pagos y saldos.',
  'Las calculadoras no guardan nada de lo que cargás.',
  'Si te olvidás la contraseña, la recuperás por email.',
];

function StepNumber({ children }: { children: number }) {
  return (
    <span
      aria-hidden
      className="grid size-10 shrink-0 place-items-center rounded-full bg-ink font-semibold text-canvas"
    >
      {children}
    </span>
  );
}

export function LandingPage() {
  return (
    <div className="min-h-dvh overflow-x-clip">
      <a
        href="#contenido"
        className="absolute -top-20 left-2 z-50 rounded-stock bg-ink px-4 py-3 text-sm font-semibold text-canvas focus:top-2"
      >
        Saltar al contenido
      </a>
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
            className="stock inline-flex min-h-12 items-center justify-center px-5 text-sm font-semibold text-ink"
          >
            Crear cuenta
          </Link>
        </nav>
      </header>

      <main
        id="contenido"
        className="mx-auto flex w-full max-w-5xl flex-col gap-16 px-4 pb-16 sm:px-8"
      >
        <section
          aria-label="Inicio"
          className="grid items-center gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-10"
        >
          <div className="pear-sheet flex min-w-0 flex-col items-start px-5 pt-8 pb-11 sm:px-10 sm:pt-12 sm:pb-14">
            <h1 className="max-w-[16ch] text-[clamp(2.1rem,8vw,3.4rem)] leading-[1.02] lg:text-[3.2rem]">
              Tu plata, tus hábitos y tus pendientes en un solo lugar.
            </h1>
            <p className="mt-4 max-w-[40ch] text-base sm:text-lg">
              Anotá gastos, marcá hábitos, recibí avisos y hacé las cuentas antes de pagar. En la
              compu y en el celular.
            </p>
            <div className="mt-6 w-full sm:w-auto">
              <DemoButton className={`stock-ink ${demoCta}`} />
            </div>
            <p className="mt-3 text-sm">
              Sin email. Trae datos de ejemplo y se borra a las 24 horas.
            </p>
            <div className="mt-4 flex w-full flex-wrap gap-3 sm:w-auto">
              <Link
                to="/register"
                className={`${accountLink} border-2 border-accent-ink hover:bg-on-accent/10`}
              >
                Crear cuenta
              </Link>
              <Link
                to="/login"
                className={`${accountLink} border-2 border-accent-ink hover:bg-on-accent/10`}
              >
                Iniciar sesión
              </Link>
            </div>
          </div>
          <figure className="flex min-w-0 flex-col items-center gap-3 text-center">
            <div className="w-full max-w-72 overflow-hidden rounded-[2.5rem] border-8 border-edge shadow-card">
              <Shot
                name="inicio"
                lazy={false}
                sizes="272px"
                className="w-full"
                alt="Pantalla de inicio: el balance del mes y, debajo, lo de hoy, con un vencido arriba"
              />
            </div>
            <figcaption className="text-sm text-ink-muted">
              La pantalla de inicio, con datos de ejemplo.
            </figcaption>
          </figure>
        </section>

        <section aria-labelledby="landing-how" className="flex flex-col gap-8">
          <div className="flex flex-col gap-2">
            <h2 id="landing-how" className="text-2xl sm:text-3xl">
              Así se usa
            </h2>
            <p className="text-base text-ink-muted">
              Cinco cosas que podés hacer desde el primer día.
            </p>
          </div>
          <ol className="flex flex-col gap-14 md:gap-18">
            {STEPS.map(({ title, text, visual }, i) => (
              <li
                key={title}
                className="grid grid-cols-[minmax(0,1fr)] items-center gap-5 md:grid-cols-2 md:gap-16"
              >
                <div
                  className={`flex max-w-md flex-col items-start gap-3 md:justify-self-center ${i % 2 ? 'md:order-2' : ''}`}
                >
                  <StepNumber>{i + 1}</StepNumber>
                  <h3 className="text-2xl">{title}</h3>
                  <p className="text-base text-ink-muted">{text}</p>
                </div>
                <div className="min-w-0">{visual}</div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="landing-start" className="flex flex-col gap-6">
          <h2 id="landing-start" className="text-2xl sm:text-3xl">
            Cómo empezar
          </h2>
          <ol className="grid gap-5 md:grid-cols-3">
            {START.map(({ title, text }, i) => (
              <li key={title} className="card flex min-w-0 flex-col gap-3 p-6">
                <StepNumber>{i + 1}</StepNumber>
                <h3 className="text-xl">{title}</h3>
                <p className="text-base text-ink-muted">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="landing-trust" className="flex flex-col gap-6">
          <h2 id="landing-trust" className="text-2xl sm:text-3xl">
            Quién ve tus datos
          </h2>
          <ul className="grid gap-x-8 md:grid-cols-2">
            {TRUST.map((t) => (
              <li key={t} className="border-t border-dashed border-edge py-3.5 text-base">
                {t}
              </li>
            ))}
          </ul>
        </section>

        <section
          aria-labelledby="landing-final"
          className="card flex flex-col items-center gap-1 px-5 py-8 text-center"
        >
          <h2 id="landing-final" className="text-2xl sm:text-3xl">
            Miralo con tus propios ojos
          </h2>
          <p className="text-base text-ink-muted">
            La demo abre la app con datos de ejemplo, sin registrarte.
          </p>
          <div className="mt-5 w-full sm:w-auto">
            <DemoButton className={`stock-primary ${demoCta}`} />
          </div>
          <div className="mt-4 flex w-full flex-wrap justify-center gap-3">
            <Link to="/register" className={`${accountLink} stock text-ink`}>
              Crear cuenta
            </Link>
            <Link to="/login" className={`${accountLink} stock text-ink`}>
              Iniciar sesión
            </Link>
          </div>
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
