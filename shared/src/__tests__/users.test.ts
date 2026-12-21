import { describe, expect, it } from 'vitest';
import { moduleToggleSchema, updateMeInputSchema } from '../index';

describe('updateMeInputSchema', () => {
  it('acepta un cambio parcial', () => {
    expect(updateMeInputSchema.parse({ theme: 'dark' })).toEqual({ theme: 'dark' });
  });

  it('rechaza un body vacío', () => {
    expect(updateMeInputSchema.safeParse({}).success).toBe(false);
  });

  it('rechaza una moneda no soportada', () => {
    expect(updateMeInputSchema.safeParse({ baseCurrency: 'XYZ' }).success).toBe(false);
  });

  it('rechaza una zona horaria inválida', () => {
    expect(updateMeInputSchema.safeParse({ timezone: 'Nowhere/City' }).success).toBe(false);
  });

  it('rechaza un nombre de más de 120 caracteres', () => {
    expect(updateMeInputSchema.safeParse({ name: 'a'.repeat(121) }).success).toBe(false);
    expect(updateMeInputSchema.safeParse({ name: 'a'.repeat(120) }).success).toBe(true);
  });

  it('rechaza IIBB fuera de 0–10 %, un modo de pago y un tema desconocidos', () => {
    expect(updateMeInputSchema.safeParse({ iibbRate: '12' }).success).toBe(false);
    expect(updateMeInputSchema.safeParse({ cardPaymentMode: 'bitcoin' }).success).toBe(false);
    expect(updateMeInputSchema.safeParse({ theme: 'blue' }).success).toBe(false);
  });

  it('rechaza un nombre vacío tras recortar espacios', () => {
    expect(updateMeInputSchema.safeParse({ name: '   ' }).success).toBe(false);
  });

  it('descarta campos que no se pueden editar', () => {
    expect(updateMeInputSchema.parse({ name: 'Ana', email: 'x@y.com' })).toEqual({ name: 'Ana' });
  });

  it('valida bordes de iibbRate (0..10 %) y monedas soportadas', () => {
    for (const [raw, normalized] of [
      ['0', '0.00'],
      ['0,00', '0.00'],
      ['10', '10.00'],
      ['10,00', '10.00'],
    ] as const) {
      expect(updateMeInputSchema.parse({ iibbRate: raw }).iibbRate).toBe(normalized);
    }
    for (const bad of ['-0.01', '10.01', '2.123', 'abc']) {
      expect(updateMeInputSchema.safeParse({ iibbRate: bad }).success).toBe(false);
    }
    for (const baseCurrency of ['ARS', 'USD', 'EUR'] as const) {
      expect(updateMeInputSchema.parse({ baseCurrency }).baseCurrency).toBe(baseCurrency);
    }
  });
});

describe('moduleToggleSchema', () => {
  it('exige enabled booleano', () => {
    expect(moduleToggleSchema.safeParse({ enabled: 'yes' }).success).toBe(false);
    expect(moduleToggleSchema.parse({ enabled: false })).toEqual({ enabled: false });
  });
});
