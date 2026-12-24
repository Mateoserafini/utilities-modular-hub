import type { Page } from '@playwright/test';

/**
 * Contraste WCAG de lo que hay en pantalla, con los colores que calcula el navegador: texto ≥ 4,5:1
 * (3:1 si es grande), íconos, bordes de checks y aros de categoría ≥ 3:1. Devuelve lo que no llega. Los controles
 * deshabilitados quedan afuera (WCAG no los exige).
 */
export async function lowContrast(page: Page, theme: 'light' | 'dark'): Promise<string[]> {
  return page.evaluate((theme) => {
    // Sin transiciones, el cambio de tema se lee ya terminado.
    const style = document.createElement('style');
    style.textContent = '*{transition:none!important;animation:none!important}';
    document.head.append(style);
    document.documentElement.dataset.theme = theme;

    const context = document.createElement('canvas').getContext('2d', {
      willReadFrequently: true,
    })!;
    type Rgba = [number, number, number, number];
    const parse = (color: string): Rgba => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      return [r!, g!, b!, a! / 255];
    };
    const over = ([r, g, b, a]: Rgba, under: Rgba): Rgba => [
      r * a + under[0] * (1 - a),
      g * a + under[1] * (1 - a),
      b * a + under[2] * (1 - a),
      1,
    ];
    const background = (element: Element | null): Rgba => {
      if (!element) return [255, 255, 255, 1];
      const color = parse(getComputedStyle(element).backgroundColor);
      return color[3] === 1 ? color : over(color, background(element.parentElement));
    };
    const opacity = (element: Element | null): number =>
      element ? Number(getComputedStyle(element).opacity) * opacity(element.parentElement) : 1;
    const luminance = ([r, g, b]: Rgba) => {
      const [x, y, z] = [r, g, b].map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * x! + 0.7152 * y! + 0.0722 * z!;
    };
    const ratio = (a: Rgba, b: Rgba) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi! + 0.05) / (lo! + 0.05);
    };

    const failures: string[] = [];
    const check = (element: Element, color: string, minimum: number, what: string) => {
      const [r, g, b, a] = parse(color);
      const bg = background(element);
      const value = ratio(over([r, g, b, a * opacity(element)], bg), bg);
      if (value < minimum) failures.push(`${theme} ${what}: ${value.toFixed(2)} < ${minimum}`);
    };

    for (const element of document.body.querySelectorAll('*')) {
      const box = element.getBoundingClientRect();
      // Sin caja, o texto solo para lectores de pantalla.
      if (box.width <= 1 || box.height <= 1 || element.closest(':disabled, option')) continue;
      // El "+" mientras hay un control debajo: invisible y sin recibir toques.
      if (element.closest('[data-covering]')) continue;
      const computed = getComputedStyle(element);
      if (computed.visibility === 'hidden') continue;
      const text = Array.from(element.childNodes)
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent!.trim())
        .join(' ')
        .trim();
      if (text) {
        const size = parseFloat(computed.fontSize);
        const large = size >= 24 || (size >= 18.66 && Number(computed.fontWeight) >= 700);
        check(element, computed.color, large ? 3 : 4.5, `"${text.slice(0, 40)}"`);
      }
      if (element.matches('svg.lucide')) {
        const owner = element.closest('[aria-label]')?.getAttribute('aria-label') ?? '';
        check(element, computed.color, 3, `ícono ${element.classList[1]} ${owner}`);
      }
      // Un check de recordatorio sin marcar no tiene ícono: se ve por su borde.
      if (element.matches('button[aria-label^="Marcar "][aria-label$=" como hecho"]')) {
        const border = computed.borderTopWidth === '0px' ? 'transparent' : computed.borderTopColor;
        check(element.parentElement!, border, 3, 'borde del check sin marcar');
      }
      // El punto de categoría se separa del fondo por su aro, no por el color elegido.
      if (element.matches('[data-dot], [data-label-dot], [data-category-dot]')) {
        const ring = /(?:rgba?|oklch|oklab|color)\([^)]*\)(?=[^,]*1px)/.exec(computed.boxShadow);
        check(element.parentElement!, ring?.[0] ?? 'transparent', 3, 'aro de categoría');
      }
    }
    style.remove();
    return failures;
  }, theme);
}
