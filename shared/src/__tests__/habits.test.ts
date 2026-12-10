import { describe, expect, it } from 'vitest';
import {
  HABIT_ICONS,
  createHabitInputSchema,
  habitToggleInputSchema,
  updateHabitInputSchema,
} from '../index';

const base = { name: 'Leer', icon: 'book-open', color: '#0F766E' };

describe('createHabitInputSchema', () => {
  it('aplica defaults: diario, sin grupo, color en minúsculas', () => {
    expect(createHabitInputSchema.parse(base)).toEqual({
      name: 'Leer',
      icon: 'book-open',
      color: '#0f766e',
      groupName: null,
      frequencyType: 'daily',
      targetDays: null,
    });
  });

  it('los defaults del spec: ícono check-circle y color #0f766e', () => {
    expect(createHabitInputSchema.parse({ name: 'Meditar' })).toMatchObject({
      icon: 'check-circle',
      color: '#0f766e',
    });
    expect(HABIT_ICONS).toContain('check-circle');
  });

  it('semanal exige días 1–7 sin repetir y los ordena', () => {
    expect(
      createHabitInputSchema.parse({ ...base, frequencyType: 'weekdays', targetDays: [5, 1, 3] })
        .targetDays,
    ).toEqual([1, 3, 5]);
    for (const ok of [[7], [1, 2, 3, 4, 5, 6, 7]]) {
      expect(
        createHabitInputSchema.parse({ ...base, frequencyType: 'weekdays', targetDays: ok })
          .targetDays,
      ).toEqual(ok);
    }
    for (const targetDays of [[], [0], [8], [1, 1], undefined]) {
      expect(
        createHabitInputSchema.safeParse({ ...base, frequencyType: 'weekdays', targetDays })
          .success,
      ).toBe(false);
    }
  });

  it('diario ignora targetDays y acepta null (lo que envía el client)', () => {
    expect(
      createHabitInputSchema.parse({ ...base, frequencyType: 'daily', targetDays: [1] }).targetDays,
    ).toBeNull();
    expect(createHabitInputSchema.parse({ name: 'Leer', targetDays: null }).targetDays).toBeNull();
  });

  it('rechaza un color que no es #RRGGBB', () => {
    for (const color of ['#abc', 'verde', '0f766e']) {
      expect(createHabitInputSchema.safeParse({ ...base, color }).success).toBe(false);
    }
  });

  it('rechaza ícono fuera del catálogo y nombre vacío', () => {
    expect(createHabitInputSchema.safeParse({ ...base, icon: 'skull' }).success).toBe(false);
    expect(createHabitInputSchema.safeParse({ ...base, name: '  ' }).success).toBe(false);
  });
});

describe('updateHabitInputSchema', () => {
  it('rechaza body vacío y valida días si se pasa a semanal', () => {
    expect(updateHabitInputSchema.safeParse({}).success).toBe(false);
    expect(
      updateHabitInputSchema.safeParse({ frequencyType: 'weekdays', targetDays: [] }).success,
    ).toBe(false);
  });
});

describe('habitToggleInputSchema', () => {
  it('la fecha es opcional y debe ser válida', () => {
    expect(habitToggleInputSchema.parse({})).toEqual({});
    expect(habitToggleInputSchema.safeParse({ date: '2026-02-30' }).success).toBe(false);
  });
});
