import { z } from 'zod';

const httpsEndpoint = z
  .url({ message: 'El endpoint de la suscripción no es válido.' })
  .max(2048, 'El endpoint de la suscripción es demasiado largo.')
  .refine((value) => value.startsWith('https://'), {
    message: 'El endpoint de la suscripción debe ser https.',
  });

/**
 * Hosts de los servicios de push de los navegadores (Chrome/Edge/Android, Firefox, Safari, Windows).
 * El server le hace POST al endpoint: aceptar cualquier URL permitiría usarlo contra hosts internos.
 */
const PUSH_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com'];
const PUSH_HOST_SUFFIXES = ['.push.apple.com', '.notify.windows.com'];

export function isKnownPushEndpoint(value: string): boolean {
  let host: string;
  try {
    host = new URL(value).hostname;
  } catch {
    return false;
  }
  return PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

const key = z.string().min(1, 'Falta una clave de la suscripción.').max(512);

/** `PushSubscription.toJSON()` del navegador; `expirationTime` y el resto se descartan. */
export const pushSubscriptionInputSchema = z.object({
  endpoint: httpsEndpoint.refine(isKnownPushEndpoint, {
    message: 'El endpoint no es de un servicio de notificaciones conocido.',
  }),
  keys: z.object({ p256dh: key, auth: key }),
});
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionInputSchema>;

export const deleteSubscriptionInputSchema = z.object({ endpoint: httpsEndpoint });

export const vapidPublicKeyResponseSchema = z.object({
  data: z.object({ publicKey: z.string().min(1) }),
});

export const testPushResponseSchema = z.object({
  data: z.object({ sent: z.number().int().min(0), failed: z.number().int().min(0) }),
});
export type TestPushResult = z.infer<typeof testPushResponseSchema>['data'];

const timeOfDay = z
  .string({ message: 'La hora debe tener el formato HH:MM.' })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'La hora debe tener el formato HH:MM.');

export const QUIET_INCOMPLETE_MESSAGE = 'Completá el inicio y el fin del horario silencioso.';
export const QUIET_EQUAL_MESSAGE =
  'El horario silencioso no puede empezar y terminar a la misma hora.';

/** Qué avisos recibe el usuario (CU-18). Horas locales `HH:MM`; sin horario silencioso, `null`. */
export const notificationPreferencesSchema = z.object({
  enabled: z.boolean(),
  remindersEnabled: z.boolean(),
  expensesNudgeEnabled: z.boolean(),
  expensesNudgeTime: timeOfDay,
  habitsNudgeEnabled: z.boolean(),
  habitsNudgeTime: timeOfDay,
  quietStart: timeOfDay.nullable(),
  quietEnd: timeOfDay.nullable(),
});
export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;

export const notificationPreferencesResponseSchema = z.object({
  data: notificationPreferencesSchema,
});

/** Edición parcial: al menos un campo; los desconocidos se descartan. */
export const updateNotificationPreferencesInputSchema = notificationPreferencesSchema
  .partial()
  .refine((input) => Object.values(input).some((value) => value !== undefined), {
    message: 'Enviá al menos un campo para actualizar.',
  });
export type UpdateNotificationPreferencesInput = z.infer<
  typeof updateNotificationPreferencesInputSchema
>;
