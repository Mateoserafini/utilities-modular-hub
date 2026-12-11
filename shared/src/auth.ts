import { z } from 'zod';
import { CARD_PAYMENT_MODES } from './card-rate';

export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const timeZoneSchema = z
  .string()
  .max(64)
  .refine(isValidTimeZone, { message: 'Zona horaria inválida.' });

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'Email inválido.' }).max(255));

export const registerInputSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio.').max(120),
  email: emailSchema,
  // bcrypt solo usa los primeros 72 bytes.
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres.').max(72),
  timezone: timeZoneSchema.optional(),
});
export type RegisterInput = z.infer<typeof registerInputSchema>;

export const loginInputSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(72),
});
export type LoginInput = z.infer<typeof loginInputSchema>;

export const publicUserSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  avatarUrl: z.string().nullable(),
  baseCurrency: z.string().length(3),
  timezone: z.string(),
  theme: z.enum(THEMES),
  emailVerified: z.boolean(),
  cardPaymentMode: z.enum(CARD_PAYMENT_MODES),
  iibbRate: z.string(),
});
export type PublicUser = z.infer<typeof publicUserSchema>;

export const authResponseSchema = z.object({
  data: z.object({
    user: publicUserSchema,
    accessToken: z.string().min(1),
  }),
});
export type AuthResponse = z.infer<typeof authResponseSchema>;

export const googleAuthInputSchema = z.object({
  idToken: z.string().min(1).max(4096),
  timezone: timeZoneSchema.optional(),
});
export type GoogleAuthInput = z.infer<typeof googleAuthInputSchema>;

export const verifyEmailInputSchema = z.object({
  token: z.string().min(1, 'Falta el token de verificación.').max(128),
});
export type VerifyEmailInput = z.infer<typeof verifyEmailInputSchema>;

export const verifyEmailResponseSchema = z.object({
  data: z.object({ emailVerified: z.literal(true) }),
});
export type VerifyEmailResponse = z.infer<typeof verifyEmailResponseSchema>;
