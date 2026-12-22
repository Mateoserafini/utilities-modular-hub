import { createECDH, randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../../config/db';
import { NotFoundError } from '../../core/errors/app-error';
import { validateBody } from '../../core/middleware/validate';
import { runTick, tickJobs } from '../notifications/notifications.service';
import type { PushPayload, PushSender } from '../notifications/push-sender';
import { findUserByEmail, markEmailVerified, replacePasswordResetToken } from './auth.repository';
import { RESET_TOKEN_TTL_MS } from './password-reset.service';
import { hashToken } from './tokens';

const verifyInputSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()) });

const tickInputSchema = z.object({ now: z.iso.datetime() });

/** Envío Web Push de E2E: no sale a internet, guarda lo que se mandaría a cada suscripción. */
export interface CapturingPushSender extends PushSender {
  sent: { endpoint: string; payload: PushPayload }[];
}

export function createCapturingPushSender(): CapturingPushSender {
  const sent: CapturingPushSender['sent'] = [];
  return {
    // Clave VAPID descartable: el client la pide para suscribirse.
    publicKey: createECDH('prime256v1').generateKeys('base64url'),
    sent,
    async send({ endpoint }, payload) {
      sent.push({ endpoint, payload });
    },
  };
}

/**
 * Atajos para los E2E de Playwright (no pueden leer el mail ni esperar al despertador).
 * `app.ts` solo los monta con `E2E_HOOKS=1` y fuera de producción.
 */
export function createE2eHooksRouter(push: CapturingPushSender): Router {
  const router = Router();
  router.post('/verify-email', validateBody(verifyInputSchema), async (req, res) => {
    const db = getDb();
    const user = await findUserByEmail(db, req.body.email);
    if (!user) throw new NotFoundError('No existe un usuario con ese email.');
    await markEmailVerified(db, user.id);
    res.status(204).end();
  });
  // Emite el token de recuperación sin mandar mail, para abrir la pantalla real desde Playwright.
  router.post('/password-reset-link', validateBody(verifyInputSchema), async (req, res) => {
    const db = getDb();
    const user = await findUserByEmail(db, req.body.email);
    if (!user) throw new NotFoundError('No existe un usuario con ese email.');
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    await replacePasswordResetToken(db, {
      userId: user.id,
      tokenHash: hashToken(token),
      createdAt: new Date(now),
      expiresAt: new Date(now + RESET_TOKEN_TTL_MS),
    });
    res.json({ data: { token } });
  });
  // El tick real con las tareas reales, en el instante que pide el test.
  router.post('/tick', validateBody(tickInputSchema), async (req, res) => {
    push.sent.length = 0;
    await runTick(tickJobs, { now: new Date(req.body.now), sender: push });
    res.json({ data: { sent: push.sent } });
  });
  return router;
}
