import type { ReactNode } from 'react';
import { Link } from 'react-router';

export function AuthLayout({
  title,
  children,
  homeLink = false,
}: {
  title: string;
  children: ReactNode;
  /** Ofrece volver a la landing (solo login y registro). */
  homeLink?: boolean;
}) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-8 px-4 py-12">
      <Link
        to="/"
        className="inline-flex min-h-11 items-center gap-2.5 self-start text-lg font-semibold tracking-tight hover:opacity-85"
      >
        <img src="/icon.svg" alt="" className="size-8" />
        Utilities Hub
      </Link>
      <div className="card flex flex-col gap-7 p-6 sm:p-8">
        <h1 className="max-w-none text-3xl leading-[1.04]">{title}</h1>
        {children}
      </div>
      {homeLink && (
        <Link
          to="/"
          className="inline-flex min-h-12 items-center self-start text-sm font-semibold text-link underline decoration-1 underline-offset-4 hover:decoration-2"
        >
          Volver al inicio
        </Link>
      )}
    </main>
  );
}
