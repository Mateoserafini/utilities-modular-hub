import type { ReactNode } from 'react';

const VARIANTS = {
  /** Confirmación junto a la acción que la produjo. */
  saved: 'text-sm font-semibold text-positive',
  /** Aviso discreto. */
  hint: 'text-sm text-ink-muted',
  /** Resultado que ocupa la pantalla (cuenta y contraseña). */
  page: 'font-semibold text-positive',
};

export function StatusNotice({
  variant,
  className = '',
  children,
}: {
  variant: keyof typeof VARIANTS;
  className?: string;
  children: ReactNode;
}) {
  return (
    <p role="status" className={`${VARIANTS[variant]} ${className}`.trim()}>
      {children}
    </p>
  );
}
