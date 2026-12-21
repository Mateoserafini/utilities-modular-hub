import { describe, expect, it } from 'vitest';
import { cardBreakdown, cardRate, normalizePercent } from '../index';

describe('cardRate', () => {
  it('ejemplo de impuestito: oficial 1656,70 pagando con dólares → +23 %', () => {
    expect(cardRate('1656.7000', { iibbPct: '2.00', paymentMode: 'dollars' })).toEqual({
      effectiveRate: '2037.7410',
      details: {
        officialRate: '1656.7000',
        ivaPct: '21.00',
        iibbPct: '2.00',
        gananciasPct: '0.00',
        paymentMode: 'dollars',
      },
    });
  });

  it('pagando en pesos suma la percepción de Ganancias (30 %) → +53 %', () => {
    const { effectiveRate, details } = cardRate('1000.0000', {
      iibbPct: '2.00',
      paymentMode: 'pesos',
    });
    expect(effectiveRate).toBe('1530.0000');
    expect(details.gananciasPct).toBe('30.00');
  });

  it('redondea la tasa efectiva a 4 decimales (half up)', () => {
    // 1234.5678 × 1.235 = 1524.691233 → 1524.6912
    expect(cardRate('1234.5678', { iibbPct: '2.50', paymentMode: 'dollars' }).effectiveRate).toBe(
      '1524.6912',
    );
  });

  it('un empate exacto sube al siguiente (half-up): 1000,0050 × 1,23 = 1230,00615 → 1230,0062', () => {
    expect(cardRate('1000.0050', { iibbPct: '2.00', paymentMode: 'dollars' }).effectiveRate).toBe(
      '1230.0062',
    );
  });

  it('IIBB 0 % deja solo el IVA', () => {
    expect(cardRate('1000.0000', { iibbPct: '0.00', paymentMode: 'dollars' }).effectiveRate).toBe(
      '1210.0000',
    );
  });
});

describe('cardBreakdown', () => {
  it('reproduce el desglose de impuestito para USD 10', () => {
    const { details } = cardRate('1656.7000', { iibbPct: '2.00', paymentMode: 'dollars' });
    expect(cardBreakdown('10.00', details)).toEqual({
      withoutTaxes: '16567.00',
      iva: '3479.07',
      iibb: '331.34',
      ganancias: '0.00',
      total: '20377.41',
    });
  });

  it('desglose pagando en pesos incluye percepción de Ganancias (30 %) y tolera redondeo independiente en centavos', () => {
    const { details } = cardRate('1656.7000', { iibbPct: '2.00', paymentMode: 'pesos' });
    expect(cardBreakdown('10.00', details)).toEqual({
      withoutTaxes: '16567.00',
      iva: '3479.07',
      iibb: '331.34',
      ganancias: '4970.10',
      total: '25347.51',
    });
    // Con montos chicos cada línea se redondea por separado y puede diferir en 0,01 respecto del total.
    expect(cardBreakdown('0.02', details)).toEqual({
      withoutTaxes: '33.13',
      iva: '6.96',
      iibb: '0.66',
      ganancias: '9.94',
      total: '50.70',
    });
    expect(cardBreakdown('0.01', details)).toEqual({
      withoutTaxes: '16.57',
      iva: '3.48',
      iibb: '0.33',
      ganancias: '4.97',
      total: '25.35',
    });
    expect(cardBreakdown('999999999.99', details).total).toBe('2534750999974.65');
  });
});

describe('normalizePercent', () => {
  it('acepta 0 a 10 con hasta 2 decimales', () => {
    expect(normalizePercent('2')).toBe('2.00');
    expect(normalizePercent('3,5')).toBe('3.50');
    expect(normalizePercent('0')).toBe('0.00');
    expect(normalizePercent('0.00')).toBe('0.00');
    expect(normalizePercent('00')).toBe('0.00');
    expect(normalizePercent('02,5')).toBe('2.50');
    expect(normalizePercent('10')).toBe('10.00');
    expect(normalizePercent('10.00')).toBe('10.00');
    for (const bad of ['10.01', '-1', 'x', '1.234', '', ' ', 'NaN', '1e1']) {
      expect(normalizePercent(bad)).toBeNull();
    }
  });
});
