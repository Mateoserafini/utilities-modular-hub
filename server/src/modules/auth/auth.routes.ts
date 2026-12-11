import { Router } from 'express';
import {
  googleAuthInputSchema,
  loginInputSchema,
  registerInputSchema,
  verifyEmailInputSchema,
} from '@hub/shared';
import { requireAuth } from '../../core/middleware/auth-jwt';
import { authRateLimit } from '../../core/middleware/rate-limit';
import { validateBody } from '../../core/middleware/validate';
import * as controller from './auth.controller';
import type { VerificationMailOptions } from './email-verification.service';
import type { GoogleVerifier } from './google-verifier';

const REFRESH_LIMIT_FACTOR = 10;

export function createAuthRouter(options: {
  rateLimitMax: number;
  googleVerifier?: GoogleVerifier;
  mail: VerificationMailOptions;
}): Router {
  const router = Router();
  const limit = (name: string, factor = 1) => authRateLimit(name, options.rateLimitMax * factor);
  router.post(
    '/register',
    limit('register'),
    validateBody(registerInputSchema),
    controller.register(options.mail),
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
  router.post(
    '/verify-email',
    limit('verify'),
    validateBody(verifyEmailInputSchema),
    controller.verify,
  );
  router.post(
    '/resend-verification',
    limit('resend'),
    requireAuth,
    controller.resend(options.mail),
  );
  return router;
}
