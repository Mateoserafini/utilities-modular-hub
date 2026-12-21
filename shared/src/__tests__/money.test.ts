import { describe, expect, it } from 'vitest';
import { convertAmount } from '../index';

describe('convertAmount', () => {
  it('redondea half-up a 2 decimales donde el float se equivoca', () => {
    expect(convertAmount('1.00', '1.0050')).toBe('1.01'); // 1,005 (float: 1.00)
    expect(convertAmount('0.35', '10.1000')).toBe('3.54'); // 3,535 (float: 3.53)
  });

  it('multiplica monto por cotización con 4 decimales', () => {
    expect(convertAmount('10.00', '2100.0000')).toBe('21000.00');
    expect(convertAmount('0.01', '0.4999')).toBe('0.00');
    expect(convertAmount('0.01', '0.5000')).toBe('0.01');
  });

  it('mantiene exactitud BigInt en bordes de NUMERIC(14,2), desbordes > 12 dígitos y tasas extremas', () => {
    expect(convertAmount('999999999999.99', '1.0000')).toBe('999999999999.99');
    expect(convertAmount('999999999999.99', '2.0000')).toBe('1999999999999.98');
    expect(convertAmount('0.01', '9999999999.9999')).toBe('100000000.00');
    expect(convertAmount('100.00', '0.0001')).toBe('0.01');
  });
});
