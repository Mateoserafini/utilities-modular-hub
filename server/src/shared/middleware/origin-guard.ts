import type { RequestHandler } from 'express';

/**
 * Rechaza pedidos cuyo Origin no está en la lista ni es el propio origen de la API.
 * `cors` solo omite los headers CORS; sin esto el pedido igual se ejecuta.
 * Los pedidos sin Origin (GET del mismo origen, curl, health checks) pasan.
 *
 * Es una defensa extra contra pedidos de navegador entre sitios: un navegador no deja
 * falsificar `Origin` ni `Host`. Los clientes que no son navegador pueden omitir `Origin`.
 *
 * El "propio origen" se arma con `req.protocol` y el header `Host`, así que depende de
 * `app.set('trust proxy', 1)`: detrás del proxy de Vercel, `req.protocol` sale de
 * `X-Forwarded-Proto`. Si un proxy dejara de reenviar ese header o reescribiera `Host`,
 * los POST del mismo origen recibirían 403. Por eso el dominio de producción tiene que
 * estar también en `CORS_ALLOWED_ORIGINS` (spec §3), y entonces pasa por la lista.
 */
export function rejectForeignOrigins(allowed: readonly string[]): RequestHandler {
  const allowlist = new Set(allowed);
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (!origin) return next();
    const self = `${req.protocol}://${req.get('host') ?? ''}`;
    if (allowlist.has(origin) || origin === self) return next();
    res.status(403).json({
      error: { code: 'FORBIDDEN_ORIGIN', message: 'Origen no permitido.', details: [] },
    });
  };
}
