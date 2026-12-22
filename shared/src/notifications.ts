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
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.port !== '' && url.port !== '443') return false;
  if (url.username !== '' || url.password !== '') return false;
  const host = url.hostname.toLowerCase();
  return (
    PUSH_HOSTS.includes(host) ||
    PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length)
  );
}

function base64UrlByteLength(value: string): number | null {
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(value)) return null;
  if (value.includes('=') && value.length % 4 !== 0) return null;
  const unpadded = value.replace(/=+$/, '');
  if (unpadded.length % 4 === 1) return null;
  return Math.floor((unpadded.length * 3) / 4);
}

const p256dhKey = z
  .string()
  .min(1, 'Falta una clave de la suscripción.')
  .max(512)
  .refine((value) => base64UrlByteLength(value) === 65, 'La clave p256dh no es válida.');

const authKey = z
  .string()
  .min(1, 'Falta una clave de la suscripción.')
  .max(512)
  .refine((value) => base64UrlByteLength(value) === 16, 'La clave auth no es válida.');

/** `PushSubscription.toJSON()` del navegador; `expirationTime` y el resto se descartan. */
export const pushSubscriptionInputSchema = z.object({
  endpoint: httpsEndpoint.refine(isKnownPushEndpoint, {
    message: 'El endpoint no es de un servicio de notificaciones conocido.',
  }),
  keys: z.object({ p256dh: p256dhKey, auth: authKey }),
});
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionInputSchema>;

export const deleteSubscriptionInputSchema = z.object({ endpoint: httpsEndpoint });

/** Un dispositivo de la cuenta (CU-17): nunca lleva el endpoint, las claves ni el user agent. */
export const pushDeviceSchema = z.object({
  id: z.uuid(),
  /** Navegador y sistema, ej. "Chrome en Android". */
  label: z.string(),
  createdAt: z.string(),
  lastSuccessAt: z.string().nullable(),
  /** SHA-256 (hex) del endpoint: el navegador reconoce el suyo sin que la API lo devuelva. */
  endpointHash: z.string(),
});
export type PushDevice = z.infer<typeof pushDeviceSchema>;

export const pushDeviceListResponseSchema = z.object({ data: z.array(pushDeviceSchema) });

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
