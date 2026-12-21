import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

// Hum: la acción primaria es cartulina pera que se hunde al presionar; la secundaria, cartulina de papel.
const variants: Record<Variant, string> = {
  primary: 'stock-primary px-5',
  secondary: 'stock px-5 text-ink',
  ghost: 'rounded-stock px-4 text-ink-muted hover:bg-sunken hover:text-ink active:bg-paper-3',
  danger: 'stock-danger px-5',
};

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={`inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-55 ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
