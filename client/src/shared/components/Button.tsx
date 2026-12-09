import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'ghost';

const variants: Record<Variant, string> = {
  primary:
    'bg-accent text-on-accent hover:bg-accent-strong active:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60',
  ghost:
    'text-ink-muted hover:bg-sunken hover:text-ink active:bg-line disabled:cursor-not-allowed disabled:opacity-60',
};

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
