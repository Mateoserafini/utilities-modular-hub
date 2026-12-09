/** Luminancia relativa WCAG de un color #RRGGBB. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Tinta legible sobre un color elegido por el usuario (categoría o hábito).
 * No depende del tema: el fondo es el color del usuario, no el del tema.
 */
export function readableInk(hex: string): 'light' | 'dark' {
  return contrastRatio(hex, '#ffffff') >= contrastRatio(hex, '#111827') ? 'light' : 'dark';
}

/** Clase de texto para usar sobre ese color. */
export function inkClass(hex: string): string {
  return readableInk(hex) === 'light' ? 'text-ink-on-color' : 'text-ink-on-light';
}
