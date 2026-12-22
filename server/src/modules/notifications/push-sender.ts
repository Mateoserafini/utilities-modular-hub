export interface PushPayload {
  title: string;
  body: string;
  /** Ruta de la app que abre el toque en la notificación. */
  url: string;
  /** Un aviso con el mismo `tag` reemplaza al anterior en vez de sumarse (reenvíos). */
  tag?: string;
}

/** Cuánto lo guarda el servicio push si el teléfono no está disponible, y con qué urgencia. */
export interface PushDelivery {
  /** Segundos. */
  ttl: number;
  /** `high` despierta a un teléfono en reposo (Doze). */
  urgency: 'normal' | 'high';
}

/** Para lo que solo sirve en el momento (la prueba). */
export const IMMEDIATE_DELIVERY: PushDelivery = { ttl: 60, urgency: 'high' };

/** Credenciales de envío de un dispositivo (nunca se loguean). */
export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * `send` rechaza con un error que lleva `statusCode` cuando el servicio push respondió
 * (404/410: la suscripción ya no existe).
 */
export interface PushSender {
  publicKey: string;
  send(target: PushTarget, payload: PushPayload, delivery?: PushDelivery): Promise<void>;
}

const SEND_TIMEOUT_MS = 5_000;

/** La librería se importa recién en el primer envío: una falla de carga solo afecta a las notificaciones. */
export function createWebPushSender(options: {
  publicKey: string;
  privateKey: string;
  subject: string;
}): PushSender {
  const { publicKey, privateKey, subject } = options;
  return {
    publicKey,
    async send(target, payload, delivery = IMMEDIATE_DELIVERY) {
      // web-push 4 es ESM con exports nombrados: no tiene `default`.
      const { sendNotification } = await import('web-push');
      await sendNotification(
        { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        JSON.stringify(payload),
        {
          vapidDetails: { subject, publicKey, privateKey },
          TTL: delivery.ttl,
          urgency: delivery.urgency,
          timeout: SEND_TIMEOUT_MS,
        },
      );
    },
  };
}
