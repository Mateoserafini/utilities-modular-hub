import { describe, expect, it } from 'vitest';
import {
  CATEGORY_COLORS,
  DEFAULT_REMINDER_CATEGORIES,
  createReminderCategoryInputSchema,
  createReminderInputSchema,
  reminderCategoryListResponseSchema,
  reminderCategoryResponseSchema,
  reminderSchema,
  updateReminderCategoryInputSchema,
  updateReminderInputSchema,
} from '../index';

const ID = '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f';

describe('DEFAULT_REMINDER_CATEGORIES', () => {
  it('son las 5 del spec con sus colores', () => {
    expect(DEFAULT_REMINDER_CATEGORIES).toEqual([
      { name: 'Salud', color: '#c24136' },
      { name: 'Trabajo', color: '#2576a6' },
      { name: 'Casa', color: '#d9a426' },
      { name: 'Pagos', color: '#2b7a4b' },
      { name: 'Personal', color: '#884c9e' },
    ]);
    for (const c of DEFAULT_REMINDER_CATEGORIES) expect(CATEGORY_COLORS).toContain(c.color);
  });
});

describe('createReminderCategoryInputSchema', () => {
  it('recorta el nombre y pasa el color a minúsculas', () => {
    expect(
      createReminderCategoryInputSchema.parse({ name: '  Viajes ', color: '#AA33CC' }),
    ).toEqual({
      name: 'Viajes',
      color: '#aa33cc',
    });
  });

  it('rechaza nombre vacío, de más de 40 y color inválido', () => {
    expect(
      createReminderCategoryInputSchema.safeParse({ name: ' ', color: '#aa33cc' }).success,
    ).toBe(false);
    expect(
      createReminderCategoryInputSchema.safeParse({ name: 'x'.repeat(41), color: '#aa33cc' })
        .success,
    ).toBe(false);
    expect(
      createReminderCategoryInputSchema.parse({ name: 'x'.repeat(40), color: '#aa33cc' }).name,
    ).toHaveLength(40);
    expect(createReminderCategoryInputSchema.safeParse({ name: 'Ok', color: 'rojo' }).success).toBe(
      false,
    );
    expect(createReminderCategoryInputSchema.safeParse({ name: 'Ok' }).success).toBe(false);
  });
});

describe('updateReminderCategoryInputSchema', () => {
  it('acepta name y/o color y rechaza un cuerpo vacío', () => {
    expect(updateReminderCategoryInputSchema.parse({ color: '#AA33CC' })).toEqual({
      color: '#aa33cc',
    });
    expect(updateReminderCategoryInputSchema.parse({ name: ' Hogar ' })).toEqual({ name: 'Hogar' });
    expect(updateReminderCategoryInputSchema.safeParse({}).success).toBe(false);
  });
});

describe('respuestas de categoría', () => {
  it('expone solo id, name y color', () => {
    const cat = { id: ID, name: 'Salud', color: '#c24136' };
    expect(reminderCategoryResponseSchema.parse({ data: cat }).data).toEqual(cat);
    expect(reminderCategoryListResponseSchema.parse({ data: [cat] }).data).toEqual([cat]);
  });
});

describe('categoryId en recordatorios', () => {
  it('es opcional en alta y edición, acepta UUID o null y rechaza otra cosa', () => {
    expect('categoryId' in createReminderInputSchema.parse({ title: 'x' })).toBe(false);
    expect(createReminderInputSchema.parse({ title: 'x', categoryId: ID }).categoryId).toBe(ID);
    expect(createReminderInputSchema.parse({ title: 'x', categoryId: null }).categoryId).toBeNull();
    expect(createReminderInputSchema.safeParse({ title: 'x', categoryId: 'nope' }).success).toBe(
      false,
    );
    expect(updateReminderInputSchema.parse({ categoryId: null })).toEqual({ categoryId: null });
    expect(updateReminderInputSchema.parse({ categoryId: ID })).toEqual({ categoryId: ID });
    expect(updateReminderInputSchema.safeParse({ categoryId: 5 }).success).toBe(false);
  });

  it('es opcional en la respuesta', () => {
    const r = {
      id: ID,
      title: 'x',
      notes: null,
      date: null,
      time: null,
      recurrence: 'none',
      weekdays: null,
      doneAt: null,
      completions: [],
    };
    expect(reminderSchema.safeParse(r).success).toBe(true);
    expect(reminderSchema.parse({ ...r, categoryId: ID }).categoryId).toBe(ID);
    expect(reminderSchema.parse({ ...r, categoryId: null }).categoryId).toBeNull();
  });
});
