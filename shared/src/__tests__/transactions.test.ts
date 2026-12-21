import { describe, expect, it } from 'vitest';
import {
  createTransactionInputSchema,
  monthBounds,
  normalizeAmount,
  todayInTimeZone,
  transactionListQuerySchema,
  updateTransactionInputSchema,
} from '../index';

const valid = {
  type: 'expense',
  amount: '1500.5',
  categoryId: '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f',
  occurredAt: '2026-12-09',
};

describe('normalizeAmount', () => {
  it('acepta coma o punto decimal y devuelve 2 decimales', () => {
    expect(normalizeAmount('1500,5')).toBe('1500.50');
    expect(normalizeAmount('1500.5')).toBe('1500.50');
    expect(normalizeAmount(' 20 ')).toBe('20.00');
  });

  it('rechaza separadores de miles ambiguos, negativos, cero y más de 2 decimales', () => {
    for (const bad of ['1.500,50', '-10', '0', '0.00', '1.234', 'abc', '', '1e3']) {
      expect(normalizeAmount(bad)).toBeNull();
    }
  });

  it('acepta el máximo que entra en NUMERIC(14,2)', () => {
    expect(normalizeAmount('999999999999.99')).toBe('999999999999.99');
  });

  it('rechaza un monto de 13 dígitos enteros', () => {
    expect(normalizeAmount('1000000000000')).toBeNull();
  });

  it('acepta el centavo mínimo, ceros a la izquierda y rechaza formatos inválidos', () => {
    expect(normalizeAmount('0,01')).toBe('0.01');
    expect(normalizeAmount('0010.50')).toBe('10.50');
    for (const bad of ['0.001', '.5', ',5', '10.', 'NaN', 'Infinity', '1 000']) {
      expect(normalizeAmount(bad)).toBeNull();
    }
  });
});

describe('createTransactionInputSchema', () => {
  it('normaliza el monto y aplica defaults', () => {
    expect(createTransactionInputSchema.parse(valid)).toEqual({
      ...valid,
      amount: '1500.50',
      isRecurring: false,
      description: null,
    });
  });

  it('rechaza el monto como número (evita floats)', () => {
    expect(createTransactionInputSchema.safeParse({ ...valid, amount: 1500.5 }).success).toBe(
      false,
    );
  });

  it('rechaza fechas inválidas', () => {
    for (const occurredAt of ['2026-02-30', '09/12/2026', '2026-13-01']) {
      expect(createTransactionInputSchema.safeParse({ ...valid, occurredAt }).success).toBe(false);
    }
  });

  it('la fecha es opcional (el server usa "hoy" del usuario)', () => {
    const { occurredAt: _omit, ...rest } = valid;
    expect(createTransactionInputSchema.parse(rest).occurredAt).toBeUndefined();
  });

  it('descarta user_id del body', () => {
    const parsed = createTransactionInputSchema.parse({ ...valid, userId: 'x', user_id: 'y' });
    expect(parsed).not.toHaveProperty('userId');
    expect(parsed).not.toHaveProperty('user_id');
  });

  it('acepta el 29/02 de un año bisiesto y rechaza el de uno común', () => {
    expect(
      createTransactionInputSchema.safeParse({ ...valid, occurredAt: '2028-02-29' }).success,
    ).toBe(true);
    expect(
      createTransactionInputSchema.safeParse({ ...valid, occurredAt: '2027-02-29' }).success,
    ).toBe(false);
  });
});

describe('updateTransactionInputSchema', () => {
  it('rechaza body vacío o solo campos desconocidos', () => {
    expect(updateTransactionInputSchema.safeParse({}).success).toBe(false);
    expect(updateTransactionInputSchema.safeParse({ unknown: 'x' }).success).toBe(false);
  });

  it('valida currency, paymentMode y exchangeRate en edición parcial', () => {
    expect(updateTransactionInputSchema.parse({ currency: 'USD', paymentMode: 'dollars' })).toEqual(
      { currency: 'USD', paymentMode: 'dollars' },
    );
    expect(updateTransactionInputSchema.safeParse({ exchangeRate: '0' }).success).toBe(false);
    expect(updateTransactionInputSchema.safeParse({ exchangeRate: 'abc' }).success).toBe(false);
    expect(updateTransactionInputSchema.safeParse({ paymentMode: 'cash' }).success).toBe(false);
  });
});

describe('transactionListQuerySchema', () => {
  it('valida el formato de mes', () => {
    expect(transactionListQuerySchema.safeParse({ month: '2026-12' }).success).toBe(true);
    expect(transactionListQuerySchema.safeParse({ month: '2026-13' }).success).toBe(false);
  });
});

describe('fechas en zona horaria del usuario', () => {
  it('a las 22:30 en Buenos Aires ya es el día siguiente en UTC, pero "hoy" sigue siendo el local', () => {
    const now = new Date('2026-12-10T01:30:00Z');
    expect(todayInTimeZone('America/Argentina/Buenos_Aires', now)).toBe('2026-12-09');
    expect(todayInTimeZone('UTC', now)).toBe('2026-12-10');
  });

  it('monthBounds devuelve el primer día del mes y del siguiente', () => {
    expect(monthBounds('2026-12')).toEqual({ from: '2026-12-01', to: '2027-01-01' });
    expect(monthBounds('2026-02')).toEqual({ from: '2026-02-01', to: '2026-03-01' });
  });
});
