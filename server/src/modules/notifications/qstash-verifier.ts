export interface QstashRequest {
  /** Cabecera `Upstash-Signature` (JWT firmado por QStash). */
  signature: string;
  /** Cuerpo crudo del pedido, byte a byte como llegó. */
  body: string;
}

/** Resuelve `true` solo si la firma es válida para ese cuerpo. */
export type QstashVerifier = (request: QstashRequest) => Promise<boolean>;

/**
 * `url` es el destino público del tick: la firma lo lleva como `sub` y, sin chequearlo, valdría la de
 * cualquier otro destino de la misma cuenta de QStash.
 */
export function createQstashVerifier(config: {
  currentSigningKey: string;
  nextSigningKey: string;
  url: string;
}): QstashVerifier {
  const { url, ...keys } = config;
  let receiver: Promise<import('@upstash/qstash').Receiver> | undefined;
  const load = () => {
    receiver ??= import('@upstash/qstash').then((m) => new m.Receiver(keys));
    receiver.catch(() => {
      receiver = undefined;
    });
    return receiver;
  };
  return async ({ signature, body }) => {
    try {
      return await (await load()).verify({ signature, body, url });
    } catch {
      // Firma inválida, vencida o clave incorrecta: no se distingue hacia afuera.
      return false;
    }
  };
}
