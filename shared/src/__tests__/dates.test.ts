import { describe, expect, it } from 'vitest';
import { daysInMonth, isoDateSchema, monthSchema, shiftMonth } from '../index';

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

  it('soporta deltas grandes negativos/positivos, módulo negativo y padding de 4 dígitos', () => {
    expect(shiftMonth('2026-01', -13)).toBe('2024-12');
    expect(shiftMonth('2026-12', 14)).toBe('2028-02');
    expect(shiftMonth('0001-01', -1)).toBe('0000-12');
    expect(shiftMonth('0000-01', -1)).toBe('-0001-12');
    expect(shiftMonth('0099-12', 1)).toBe('0100-01');
  });
});

describe('daysInMonth', () => {
  it('calcula bisiestos y años seculares correctamente', () => {
    expect(daysInMonth('2024-02')).toBe(29);
    expect(daysInMonth('2026-02')).toBe(28);
    expect(daysInMonth('2000-02')).toBe(29);
    expect(daysInMonth('2100-02')).toBe(28);
  });
});

describe('rango válido de años en isoDateSchema y monthSchema (1900–2100)', () => {
  it('acepta bordes 1900 y 2100 y rechaza años fuera de rango como 0000 o 9999', () => {
    expect(isoDateSchema.safeParse('1900-01-01').success).toBe(true);
    expect(isoDateSchema.safeParse('2100-12-31').success).toBe(true);
    for (const bad of ['0000-01-01', '1899-12-31', '2101-01-01', '9999-12-31']) {
      expect(isoDateSchema.safeParse(bad).success).toBe(false);
    }

    expect(monthSchema.safeParse('1900-01').success).toBe(true);
    expect(monthSchema.safeParse('2100-12').success).toBe(true);
    for (const bad of ['0000-01', '1899-12', '2101-01', '9999-12']) {
      expect(monthSchema.safeParse(bad).success).toBe(false);
    }
  });
});
