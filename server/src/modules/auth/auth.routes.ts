import { Router } from 'express';
import { googleAuthInputSchema, loginInputSchema, registerInputSchema } from '@hub/shared';
import { authRateLimit } from '../../shared/middleware/rate-limit';
import { validateBody } from '../../shared/middleware/validate';
import * as controller from './auth.controller';
import type { GoogleVerifier } from './google-verifier';

export function createAuthRouter(options: {
  rateLimitMax: number;
  googleVerifier?: GoogleVerifier;
}): Router {
  const router = Router();
  const limit = (name: string) => authRateLimit(name, options.rateLimitMax);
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
  router.post('/refresh', limit('refresh'), controller.refresh);
  router.post('/logout', controller.logout);
  return router;
}
