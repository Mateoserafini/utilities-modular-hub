import type { ReactNode } from 'react';

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-8 px-4 py-12">
      <p className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
        <img src="/icon.svg" alt="" className="size-8" />
        Utilities Hub
      </p>
      <div className="card flex flex-col gap-7 p-6 sm:p-8">
        <h1 className="text-3xl leading-[1.04]">{title}</h1>
        {children}
      </div>
    </main>
  );
}
