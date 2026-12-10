import { describe, expect, it } from 'vitest';
import { contrastRatio, readableInk } from '../color';

describe('readableInk', () => {
  it('sobre colores oscuros usa tinta clara', () => {
    for (const hex of ['#0f766e', '#6366f1', '#1e3a8a']) {
      expect(readableInk(hex)).toBe('light');
    }
  });

  it('sobre colores claros usa tinta oscura', () => {
    for (const hex of ['#eab308', '#ffffff', '#fde68a']) {
      expect(readableInk(hex)).toBe('dark');
    }
  });

  it('la tinta elegida siempre tiene al menos 3:1 de contraste', () => {
    for (const hex of [
      '#0f766e',
      '#eab308',
      '#0ea5e9',
      '#64748b',
      '#78716c',
      '#f97316',
      '#db2777',
    ]) {
      const ink = readableInk(hex) === 'light' ? '#ffffff' : '#111827';
      expect(contrastRatio(hex, ink)).toBeGreaterThanOrEqual(3);
    }
  });
});
