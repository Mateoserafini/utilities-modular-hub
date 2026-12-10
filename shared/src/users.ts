import { z } from 'zod';
import { THEMES, publicUserSchema, timeZoneSchema } from './auth';
import { CARD_PAYMENT_MODES, normalizePercent } from './card-rate';
import { MODULE_KEYS } from './modules';

// Monedas base admitidas (CU-03). v1: la multimoneda (tasa automática o manual) solo existe
// con base ARS y USD como moneda extranjera; con otra base todo se carga en la moneda base (CU-08).
export const SUPPORTED_CURRENCIES = ['ARS', 'USD', 'EUR'] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

export const updateMeInputSchema = z
  .object({
    name: z.string().trim().min(1, 'El nombre es obligatorio.').max(120),
    baseCurrency: z.enum(SUPPORTED_CURRENCIES, { message: 'Moneda no soportada.' }),
    timezone: timeZoneSchema,
    theme: z.enum(THEMES),
    cardPaymentMode: z.enum(CARD_PAYMENT_MODES),
    iibbRate: z.string().transform((value, ctx) => {
      const normalized = normalizePercent(value);
      if (!normalized) {
        ctx.addIssue({ code: 'custom', message: 'IIBB debe estar entre 0 y 10 %.' });
        return z.NEVER;
      }
      return normalized;
    }),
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
