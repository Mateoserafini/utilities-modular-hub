import { Router } from 'express';
import { googleAuthInputSchema, loginInputSchema, registerInputSchema } from '@hub/shared';
import { authRateLimit } from '../../shared/middleware/rate-limit';
import { validateBody } from '../../shared/middleware/validate';
import * as controller from './auth.controller';
import type { GoogleVerifier } from './google-verifier';

const REFRESH_LIMIT_FACTOR = 10;

export function createAuthRouter(options: {
  rateLimitMax: number;
  googleVerifier?: GoogleVerifier;
}): Router {
  const router = Router();
  const limit = (name: string, factor = 1) => authRateLimit(name, options.rateLimitMax * factor);
  router.post(
    '/register',
    limit('register'),
    validateBody(registerInputSchema),
    controller.register,
  );
  router.post('/login', limit('login'), validateBody(loginInputSchema), controller.login);
  router.post(
    '/google',
    limit('google'),
    validateBody(googleAuthInputSchema),
    controller.google(options.googleVerifier),
  );
  // El client llama a refresh en cada carga de página: tolera 10 veces más que login/registro.
  router.post('/refresh', limit('refresh', REFRESH_LIMIT_FACTOR), controller.refresh);
  router.post('/logout', controller.logout);
  return router;
}
