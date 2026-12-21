import type { ReactNode } from 'react';

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-2">
      <h1 className="max-w-none text-3xl leading-[1.04] sm:text-4xl">{title}</h1>
      {children && <p className="text-base text-ink-muted">{children}</p>}
    </div>
  );
}
