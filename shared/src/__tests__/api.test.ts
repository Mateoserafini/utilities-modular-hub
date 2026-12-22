import { describe, expect, it } from 'vitest';
import { MODULE_KEYS, apiErrorSchema, healthResponseSchema } from '../index';

describe('apiErrorSchema', () => {
  it('acepta un error con el formato estándar', () => {
    expect(
      apiErrorSchema.safeParse({ error: { code: 'NOT_FOUND', message: 'x', details: [] } }).success,
    ).toBe(true);
  });

  it('rechaza un error sin code', () => {
    expect(apiErrorSchema.safeParse({ error: { message: 'x', details: [] } }).success).toBe(false);
  });
});

describe('healthResponseSchema', () => {
  it('rechaza un status desconocido', () => {
    expect(healthResponseSchema.safeParse({ data: { status: 'meh', db: 'up' } }).success).toBe(
      false,
    );
  });
});

describe('MODULE_KEYS', () => {
  it('contiene expenses, habits, splits, payments, reminders y groups', () => {
    expect(MODULE_KEYS).toEqual([
      'expenses',
      'habits',
      'splits',
      'payments',
      'reminders',
      'groups',
    ]);
  });
});
