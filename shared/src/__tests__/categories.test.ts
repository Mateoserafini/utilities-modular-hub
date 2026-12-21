import { describe, expect, it } from 'vitest';
import {
  CATEGORY_COLORS,
  CATEGORY_COLOR_LABELS,
  CATEGORY_ICONS,
  createCategoryInputSchema,
  updateCategoryInputSchema,
} from '../index';

const valid = { name: 'Mascotas', type: 'expense', icon: 'paw-print', color: '#AA33cc' };

describe('CATEGORY_ICONS', () => {
  it('incluye todos los íconos de las categorías sembradas', () => {
    for (const icon of [
      'home',
      'receipt',
      'zap',
      'flame',
      'utensils',
      'car',
      'headphones',
      'tag',
      'briefcase',
      'laptop',
      'wallet',
    ]) {
      expect(CATEGORY_ICONS).toContain(icon);
    }
  });

  it('CATEGORY_COLORS define 12 colores Hum únicos con etiqueta en español', () => {
    expect(CATEGORY_COLORS).toHaveLength(12);
    expect(new Set(CATEGORY_COLORS).size).toBe(12);
    for (const hex of CATEGORY_COLORS) {
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
      expect(CATEGORY_COLOR_LABELS[hex].trim().length).toBeGreaterThan(0);
    }
  });
});

describe('createCategoryInputSchema', () => {
  it('normaliza el color a minúsculas y recorta el nombre', () => {
    expect(createCategoryInputSchema.parse({ ...valid, name: '  Mascotas ' })).toEqual({
      ...valid,
      color: '#aa33cc',
    });
  });

  it('acepta descripción nula u omitida', () => {
    expect(createCategoryInputSchema.safeParse({ ...valid, description: null }).success).toBe(true);
    expect(createCategoryInputSchema.safeParse(valid).success).toBe(true);
  });

  it('una descripción vacía se guarda como null', () => {
    expect(createCategoryInputSchema.parse({ ...valid, description: '  ' }).description).toBeNull();
  });

  it('rechaza un ícono fuera del catálogo', () => {
    expect(createCategoryInputSchema.safeParse({ ...valid, icon: 'skull' }).success).toBe(false);
  });

  it('rechaza un color que no es #RRGGBB', () => {
    for (const color of ['#abc', 'red', '#12345g', 'aa33cc']) {
      expect(createCategoryInputSchema.safeParse({ ...valid, color }).success).toBe(false);
    }
  });

  it('rechaza un tipo desconocido', () => {
    expect(createCategoryInputSchema.safeParse({ ...valid, type: 'saving' }).success).toBe(false);
  });

  it('acepta un nombre de 60 caracteres', () => {
    expect(createCategoryInputSchema.safeParse({ ...valid, name: 'x'.repeat(60) }).success).toBe(
      true,
    );
  });

  it('la descripción acepta 160 caracteres y rechaza 161', () => {
    const description = (n: number) => ({ ...valid, description: 'd'.repeat(n) });
    expect(createCategoryInputSchema.safeParse(description(160)).success).toBe(true);
    expect(createCategoryInputSchema.safeParse(description(161)).success).toBe(false);
  });

  it('rechaza nombres de más de 60 caracteres', () => {
    expect(createCategoryInputSchema.safeParse({ ...valid, name: 'x'.repeat(61) }).success).toBe(
      false,
    );
  });
});

describe('updateCategoryInputSchema', () => {
  it('no permite cambiar el tipo', () => {
    expect(updateCategoryInputSchema.parse({ name: 'X', type: 'income' })).toEqual({ name: 'X' });
  });

  it('rechaza un body vacío', () => {
    expect(updateCategoryInputSchema.safeParse({}).success).toBe(false);
  });

  it('un body con solo el tipo no tiene cambios válidos', () => {
    expect(updateCategoryInputSchema.safeParse({ type: 'income' }).success).toBe(false);
  });
});
