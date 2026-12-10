import { describe, expect, it } from 'vitest';
import { shiftMonth } from '../index';

describe('shiftMonth', () => {
  it('cruza el fin de año hacia adelante', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });

  it('cruza el fin de año hacia atrás', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('retrocede varios meses dentro del año', () => {
    expect(shiftMonth('2026-03', -2)).toBe('2026-01');
  });

  it('con delta 0 devuelve el mismo mes', () => {
    expect(shiftMonth('2026-07', 0)).toBe('2026-07');
  });
});
