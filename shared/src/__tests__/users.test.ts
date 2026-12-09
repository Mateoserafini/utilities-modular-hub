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

  it('rechaza un nombre vacío tras recortar espacios', () => {
    expect(updateMeInputSchema.safeParse({ name: '   ' }).success).toBe(false);
  });

  it('descarta campos que no se pueden editar', () => {
    expect(updateMeInputSchema.parse({ name: 'Ana', email: 'x@y.com' })).toEqual({ name: 'Ana' });
  });
});

describe('moduleToggleSchema', () => {
  it('exige enabled booleano', () => {
    expect(moduleToggleSchema.safeParse({ enabled: 'yes' }).success).toBe(false);
    expect(moduleToggleSchema.parse({ enabled: false })).toEqual({ enabled: false });
  });
});
