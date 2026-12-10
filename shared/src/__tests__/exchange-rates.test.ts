import { describe, expect, it } from 'vitest';
import {
  autoRatePair,
  createTransactionInputSchema,
  exchangeRateQuerySchema,
  normalizeRate,
} from '../index';

describe('normalizeRate', () => {
  it('normaliza a 4 decimales con coma o punto', () => {
    expect(normalizeRate('1450,25')).toBe('1450.2500');
    expect(normalizeRate('0.9')).toBe('0.9000');
  });

  it('rechaza cero, negativos, más de 4 decimales y valores fuera de NUMERIC(14,4)', () => {
    for (const bad of ['0', '-1', '1.23456', 'x', '12345678901']) {
      expect(normalizeRate(bad)).toBeNull();
    }
  });
});

describe('normalizeRate: límite de dígitos enteros', () => {
  it('acepta 10 dígitos enteros y rechaza 11', () => {
    expect(normalizeRate('9999999999')).toBe('9999999999.0000');
    expect(normalizeRate('10000000000')).toBeNull();
  });
});

describe('autoRatePair', () => {
  it('solo USD→ARS tiene cotización automática (oficial + impuestos)', () => {
    expect(autoRatePair('USD', 'ARS')).toEqual({ from: 'USD', to: 'ARS', type: 'oficial' });
    expect(autoRatePair('ARS', 'USD')).toBeNull();
    expect(autoRatePair('EUR', 'ARS')).toBeNull();
  });
});

describe('exchangeRateQuerySchema', () => {
  it('acepta USD→ARS oficial y rechaza otros pares', () => {
    expect(
      exchangeRateQuerySchema.safeParse({ from: 'USD', to: 'ARS', type: 'oficial' }).success,
    ).toBe(true);
    expect(
      exchangeRateQuerySchema.safeParse({ from: 'EUR', to: 'ARS', type: 'oficial' }).success,
    ).toBe(false);
  });
});

describe('createTransactionInputSchema con multimoneda', () => {
  it('acepta moneda soportada y tasa manual normalizada', () => {
    const parsed = createTransactionInputSchema.parse({
      type: 'expense',
      amount: '20',
      currency: 'USD',
      exchangeRate: '1450,5',
      categoryId: '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f',
    });
    expect(parsed).toMatchObject({ currency: 'USD', exchangeRate: '1450.5000' });
  });

  it('rechaza una moneda no soportada', () => {
    expect(
      createTransactionInputSchema.safeParse({
        type: 'expense',
        amount: '20',
        currency: 'JPY',
        categoryId: '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f',
      }).success,
    ).toBe(false);
  });
});
