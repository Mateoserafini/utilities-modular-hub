import { z } from 'zod';
import { categoryColorSchema } from './categories';

/** Categorías de Recordatorios (CU-21): propias del módulo, solo nombre y color. */
export const DEFAULT_REMINDER_CATEGORIES: readonly { name: string; color: string }[] = [
  { name: 'Salud', color: '#c24136' },
  { name: 'Trabajo', color: '#2576a6' },
  { name: 'Casa', color: '#d9a426' },
  { name: 'Pagos', color: '#2b7a4b' },
  { name: 'Personal', color: '#884c9e' },
];

const nameSchema = z
  .string()
  .trim()
  .min(1, 'El nombre es obligatorio.')
  .max(40, 'Máximo 40 caracteres.');

export const createReminderCategoryInputSchema = z.object({
  name: nameSchema,
  color: categoryColorSchema,
});
export type CreateReminderCategoryInput = z.input<typeof createReminderCategoryInputSchema>;

export const updateReminderCategoryInputSchema = z
  .object({ name: nameSchema, color: categoryColorSchema })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'No hay cambios para guardar.' });
export type UpdateReminderCategoryInput = z.input<typeof updateReminderCategoryInputSchema>;

export const reminderCategorySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  color: z.string(),
});
export type ReminderCategory = z.infer<typeof reminderCategorySchema>;

export const reminderCategoryResponseSchema = z.object({ data: reminderCategorySchema });
export const reminderCategoryListResponseSchema = z.object({
  data: z.array(reminderCategorySchema),
});
