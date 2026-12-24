import { useSyncExternalStore } from 'react';
import { CAPTURES } from './captures';

/** El tema de la app vive en `<html data-theme>` (ThemeSync), no en la preferencia del sistema. */
function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

const currentTheme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

/** Captura real de la app en el tema actual (solo se baja esa), en 1x y 2x y con su tamaño fijo. */
export function Shot({
  name,
  alt,
  sizes,
  lazy = true,
  className,
}: {
  name: keyof typeof CAPTURES;
  alt: string;
  sizes: string;
  lazy?: boolean;
  className: string;
}) {
  const theme = useSyncExternalStore(subscribe, currentTheme);
  const { width, height } = CAPTURES[name];
  const file = (w: number) => `/landing/${name}-${theme}-${w}.webp`;
  return (
    <img
      src={file(width)}
      srcSet={`${file(width)} ${width}w, ${file(width * 2)} ${width * 2}w`}
      sizes={sizes}
      width={width}
      height={height}
      alt={alt}
      loading={lazy ? 'lazy' : undefined}
      className={className}
    />
  );
}
