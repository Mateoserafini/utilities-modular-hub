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
