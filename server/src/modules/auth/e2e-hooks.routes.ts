import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../../config/db';
import { NotFoundError } from '../../core/errors/app-error';
import { validateBody } from '../../core/middleware/validate';
import { findUserByEmail, markEmailVerified } from './auth.repository';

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
  return router;
}
