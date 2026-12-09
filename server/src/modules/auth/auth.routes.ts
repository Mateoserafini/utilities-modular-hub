import { Router } from 'express';
import { registerInputSchema } from '@hub/shared';
import { validateBody } from '../../shared/middleware/validate';
import * as controller from './auth.controller';

export function createAuthRouter(): Router {
  const router = Router();
  router.post('/register', validateBody(registerInputSchema), controller.register);
  return router;
}
