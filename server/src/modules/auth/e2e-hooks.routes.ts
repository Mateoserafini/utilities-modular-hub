import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../../config/db';
import { NotFoundError } from '../../core/errors/app-error';
import { validateBody } from '../../core/middleware/validate';
import { findUserByEmail, markEmailVerified, replacePasswordResetToken } from './auth.repository';
import { RESET_TOKEN_TTL_MS } from './password-reset.service';
import { hashToken } from './tokens';

const verifyInputSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()) });

/**
 * Atajos para los E2E de Playwright (no pueden leer el mail). `app.ts` solo los monta con
 * `E2E_HOOKS=1` y fuera de producción.
 */
export function createE2eHooksRouter(): Router {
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
  return router;
}
