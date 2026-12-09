import { Router } from 'express';
import { loginInputSchema, registerInputSchema } from '@hub/shared';
import { validateBody } from '../../shared/middleware/validate';
import * as controller from './auth.controller';

export function createAuthRouter(): Router {
  const router = Router();
  router.post('/register', validateBody(registerInputSchema), controller.register);
  router.post('/login', validateBody(loginInputSchema), controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  return router;
}
