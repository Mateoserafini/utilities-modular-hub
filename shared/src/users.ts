import { z } from 'zod';
import { THEMES, publicUserSchema, timeZoneSchema } from './auth';
import { MODULE_KEYS } from './modules';

// v1: la cotización automática solo cubre USD↔ARS; EUR queda disponible con tasa manual.
export const SUPPORTED_CURRENCIES = ['ARS', 'USD', 'EUR'] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

export const updateMeInputSchema = z
  .object({
    name: z.string().trim().min(1, 'El nombre es obligatorio.').max(120),
    baseCurrency: z.enum(SUPPORTED_CURRENCIES, { message: 'Moneda no soportada.' }),
    timezone: timeZoneSchema,
    theme: z.enum(THEMES),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'No hay cambios para guardar.' });
export type UpdateMeInput = z.infer<typeof updateMeInputSchema>;

export const moduleKeySchema = z.enum(MODULE_KEYS, { message: 'Módulo inexistente.' });

export const moduleToggleSchema = z.object({ enabled: z.boolean() });
export type ModuleToggleInput = z.infer<typeof moduleToggleSchema>;

export const userModuleSchema = z.object({ key: moduleKeySchema, enabled: z.boolean() });
export type UserModule = z.infer<typeof userModuleSchema>;

export const meResponseSchema = z.object({
  data: z.object({
    user: publicUserSchema,
    modules: z.array(userModuleSchema),
  }),
});
export type MeResponse = z.infer<typeof meResponseSchema>;
export type Me = MeResponse['data'];
