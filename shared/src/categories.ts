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

/** Paleta Hum sugerida en la UI (12 tonos con contraste WCAG AA ≥ 4,5:1); la API acepta cualquier #RRGGBB. */
export const CATEGORY_COLORS = [
  '#c24136',
  '#dc6e24',
  '#d9a426',
  '#4f7a1f',
  '#2b7a4b',
  '#1d786e',
  '#2576a6',
  '#565cb0',
  '#884c9e',
  '#b53f6b',
  '#526577',
  '#766558',
] as const;

export type CategoryColor = (typeof CATEGORY_COLORS)[number];

/** Nombres accesibles en español para la paleta Hum sugerida. */
export const CATEGORY_COLOR_LABELS: Record<CategoryColor, string> = {
  '#c24136': 'Terracota',
  '#dc6e24': 'Calabaza',
  '#d9a426': 'Ocre',
  '#4f7a1f': 'Oliva',
  '#2b7a4b': 'Bosque',
  '#1d786e': 'Pino',
  '#2576a6': 'Cerúleo',
  '#565cb0': 'Índigo',
  '#884c9e': 'Ciruela',
  '#b53f6b': 'Frambuesa',
  '#526577': 'Pizarra',
  '#766558': 'Tierra',
};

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
export const categoryColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'El color debe tener formato #RRGGBB.')
  .transform((value) => value.toLowerCase());

export const createCategoryInputSchema = z.object({
  name: nameSchema,
  type: z.enum(TRANSACTION_TYPES, { message: 'Tipo inválido.' }),
  icon: iconSchema,
  color: categoryColorSchema,
  description: descriptionSchema.optional(),
});
export type CreateCategoryInput = z.input<typeof createCategoryInputSchema>;

export const updateCategoryInputSchema = z
  .object({
    name: nameSchema,
    icon: iconSchema,
    color: categoryColorSchema,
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
