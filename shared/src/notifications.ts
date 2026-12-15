import { z } from 'zod';

const httpsEndpoint = z
  .url({ message: 'El endpoint de la suscripción no es válido.' })
  .max(2048, 'El endpoint de la suscripción es demasiado largo.')
  .refine((value) => value.startsWith('https://'), {
    message: 'El endpoint de la suscripción debe ser https.',
  });

const key = z.string().min(1, 'Falta una clave de la suscripción.').max(512);

/** `PushSubscription.toJSON()` del navegador; `expirationTime` y el resto se descartan. */
export const pushSubscriptionInputSchema = z.object({
  endpoint: httpsEndpoint,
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
