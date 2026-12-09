import { z } from 'zod';

/** Catálogo oficial de íconos (nombres de Lucide). El client mapea cada clave a su componente. */
export const CATEGORY_ICONS = [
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
  'shopping-cart',
  'shopping-bag',
  'coffee',
  'heart-pulse',
  'pill',
  'dumbbell',
  'graduation-cap',
  'book-open',
  'plane',
  'bus',
  'fuel',
  'wifi',
  'smartphone',
  'tv',
  'gamepad-2',
  'film',
  'music',
  'gift',
  'baby',
  'paw-print',
  'shirt',
  'scissors',
  'wrench',
  'landmark',
  'piggy-bank',
  'banknote',
  'coins',
  'trending-up',
  'droplet',
] as const;
export type CategoryIcon = (typeof CATEGORY_ICONS)[number];

/** Paleta sugerida en la UI; la API acepta cualquier #RRGGBB. */
export const CATEGORY_COLORS = [
  '#ef4444',
  '#f97316',
  '#eab308',
  '#65a30d',
  '#16a34a',
  '#0d9488',
  '#0ea5e9',
  '#6366f1',
  '#a855f7',
  '#db2777',
  '#64748b',
  '#78716c',
] as const;

export const TRANSACTION_TYPES = ['expense', 'income'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

const nameSchema = z
  .string()
  .trim()
  .min(1, 'El nombre es obligatorio.')
  .max(60, 'Máximo 60 caracteres.');
const descriptionSchema = z
  .string()
  .trim()
  .max(160, 'Máximo 160 caracteres.')
  .nullable()
  .transform((value) => (value ? value : null));
const iconSchema = z.enum(CATEGORY_ICONS, { message: 'Ícono no disponible.' });
const colorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'El color debe tener formato #RRGGBB.')
  .transform((value) => value.toLowerCase());

export const createCategoryInputSchema = z.object({
  name: nameSchema,
  type: z.enum(TRANSACTION_TYPES, { message: 'Tipo inválido.' }),
  icon: iconSchema,
  color: colorSchema,
  description: descriptionSchema.optional(),
});
export type CreateCategoryInput = z.input<typeof createCategoryInputSchema>;

export const updateCategoryInputSchema = z
  .object({
    name: nameSchema,
    icon: iconSchema,
    color: colorSchema,
    description: descriptionSchema,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'No hay cambios para guardar.' });
export type UpdateCategoryInput = z.input<typeof updateCategoryInputSchema>;

export const categoryListQuerySchema = z.object({
  type: z.enum(TRANSACTION_TYPES).optional(),
});

export const categorySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  type: z.enum(TRANSACTION_TYPES),
  icon: iconSchema,
  color: z.string(),
  isDefaultSeed: z.boolean(),
});
export type Category = z.infer<typeof categorySchema>;

export const categoryResponseSchema = z.object({ data: categorySchema });
export const categoryListResponseSchema = z.object({ data: z.array(categorySchema) });

export const categoryDeleteResponseSchema = z.object({
  data: z.object({ id: z.uuid(), result: z.enum(['deleted', 'archived']) }),
});
