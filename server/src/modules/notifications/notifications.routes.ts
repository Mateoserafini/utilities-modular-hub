import express, { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  deleteSubscriptionInputSchema,
  pushSubscriptionInputSchema,
  updateNotificationPreferencesInputSchema,
} from '@hub/shared';
import { ServiceUnavailableError, UnauthorizedError } from '../../core/errors/app-error';
import { getUserId, requireAuth } from '../../core/middleware/auth-jwt';
import { userRateLimit } from '../../core/middleware/rate-limit';
import { requireVerified } from '../../core/middleware/require-verified';
import { validateBody, validateParams } from '../../core/middleware/validate';
import * as service from './notifications.service';
import * as preferences from './preferences.service';
import type { PushSender } from './push-sender';
import type { QstashVerifier } from './qstash-verifier';

const PUSH_NOT_CONFIGURED = 'Las notificaciones todavía no están configuradas en el servidor.';
const TEST_WINDOW_MS = 10 * 60 * 1000;
const TEST_MAX = 5;
const SUBSCRIBE_WINDOW_MS = 10 * 60 * 1000;
const SUBSCRIBE_MAX = 20;

const deviceParams = validateParams(z.object({ id: z.uuid({ message: 'Id inválido.' }) }));

export function createNotificationsRouter(options: { pushSender?: PushSender }): Router {
  const { pushSender } = options;
  const router = Router();

  const requirePush: RequestHandler = (_req, res, next) => {
    if (!pushSender) throw new ServiceUnavailableError(PUSH_NOT_CONFIGURED);
    res.locals.pushSender = pushSender;
    next();
  };

  // Público: la clave pública VAPID no es un secreto y el client la necesita para suscribirse.
  router.get('/vapid-public-key', requirePush, (_req, res) => {
    res.json({ data: { publicKey: pushSender!.publicKey } });
  });

  router.use(requireAuth, requireVerified);

  // Las preferencias son de la cuenta y no dependen de VAPID: sin `requirePush`.
  router.get('/preferences', async (req, res) => {
    res.json({ data: await preferences.get(getUserId(req)) });
  });
  router.patch(
    '/preferences',
    validateBody(updateNotificationPreferencesInputSchema),
    async (req, res) => {
      res.json({ data: await preferences.update(getUserId(req), req.body) });
    },
  );

  // Listar y quitar dispositivos no necesita VAPID: sin `requirePush`.
  router.get('/subscriptions', async (req, res) => {
    res.json({ data: await service.listDevices(getUserId(req)) });
  });
  router.delete('/subscriptions/:id', deviceParams, async (req, res) => {
    await service.removeDevice(getUserId(req), String(req.params.id));
    res.status(204).end();
  });
  router.post(
    '/subscriptions',
    requirePush,
    userRateLimit({
      name: 'push-subscribe',
      windowMs: SUBSCRIBE_WINDOW_MS,
      max: SUBSCRIBE_MAX,
      message:
        'Hiciste demasiados cambios de notificaciones seguidos. Probá de nuevo en unos minutos.',
    }),
    validateBody(pushSubscriptionInputSchema),
    async (req, res) => {
      const data = await service.subscribe(getUserId(req), req.body, req.get('user-agent'));
      res.status(201).json({ data });
    },
  );
  router.delete('/subscriptions', async (req, res) => {
    const { endpoint } = deleteSubscriptionInputSchema.parse({
      endpoint: req.body?.endpoint ?? req.query.endpoint,
    });
    await service.unsubscribe(getUserId(req), endpoint);
    res.status(204).end();
  });
  router.post(
    '/test',
    requirePush,
    userRateLimit({
      name: 'push-test',
      windowMs: TEST_WINDOW_MS,
      max: TEST_MAX,
      message: 'Hiciste muchas pruebas seguidas. Probá de nuevo en unos minutos.',
    }),
    async (req, res) => {
      res.json({ data: await service.sendTest(getUserId(req), pushSender!) });
    },
  );
  return router;
}

/**
 * Endpoint del despertador (QStash). Sin JWT: se autentica con la firma sobre el cuerpo crudo, así que
 * este router se monta antes de `express.json` y lee el cuerpo con `express.raw`.
 */
export function createInternalNotificationsRouter(options: {
  verifier?: QstashVerifier;
  jobs: service.TickJob[];
  pushSender?: PushSender;
  now: () => Date;
}): Router {
  const { verifier, jobs, pushSender, now } = options;
  const router = Router();
  router.post('/tick', express.raw({ type: () => true, limit: '100kb' }), async (req, res) => {
    if (!verifier) {
      throw new ServiceUnavailableError('El despertador de notificaciones no está configurado.');
    }
    const signature = req.get('upstash-signature');
    if (!signature) throw new UnauthorizedError('Firma inválida.');
    const body = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    if (!(await verifier({ signature, body }))) throw new UnauthorizedError('Firma inválida.');
    await service.runTick(jobs, { now: now(), sender: pushSender });
    res.json({ data: { ok: true } });
  });
  return router;
}
