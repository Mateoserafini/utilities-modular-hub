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

const MAX_PASSWORD_UTF8_BYTES = 72;
const withinBcryptByteLimit = (value: string) =>
  new TextEncoder().encode(value).length <= MAX_PASSWORD_UTF8_BYTES;

// bcrypt solo usa los primeros 72 bytes UTF-8.
export const passwordSchema = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres.')
  .refine(withinBcryptByteLimit, 'La contraseña no puede superar los 72 bytes.');

export const registerInputSchema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio.').max(120),
  email: emailSchema,
  password: passwordSchema,
  timezone: timeZoneSchema.optional(),
});
export type RegisterInput = z.infer<typeof registerInputSchema>;

export const loginInputSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1)
    .refine(withinBcryptByteLimit, 'La contraseña no puede superar los 72 bytes.'),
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
  /** Solo en cuentas demo (CU-19): instante ISO en que vence y se borra. En las reales no está la clave. */
  demoExpiresAt: z.string().optional(),
});
export type PublicUser = z.infer<typeof publicUserSchema>;

export const authResponseSchema = z.object({
  data: z.object({
    user: publicUserSchema,
    accessToken: z.string().min(1),
  }),
});
export type AuthResponse = z.infer<typeof authResponseSchema>;

/** Cuánto dura una cuenta demo (CU-19). */
export const DEMO_DURATION_HOURS = 24;

export const demoInputSchema = z.object({ timezone: timeZoneSchema.optional() });
export type DemoInput = z.infer<typeof demoInputSchema>;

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

export const forgotPasswordInputSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordInputSchema>;

export const resetPasswordInputSchema = z.object({
  token: z.string().min(1, 'Falta el token para restablecer la contraseña.').max(128),
  password: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordInputSchema>;

/** Respuesta `{ data: { message } }` de la recuperación de contraseña. */
export const messageResponseSchema = z.object({ data: z.object({ message: z.string() }) });
export type MessageResponse = z.infer<typeof messageResponseSchema>;

/** Cuánto dura el link de recuperación de contraseña: lo usan el server (vencimiento) y los textos. */
export const RESET_TOKEN_TTL_MINUTES = 30;

export function resetTokenTtlText(): string {
  return `${RESET_TOKEN_TTL_MINUTES} minutos`;
}
