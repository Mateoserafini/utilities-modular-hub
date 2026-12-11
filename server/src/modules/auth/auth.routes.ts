import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  googleAuthInputSchema,
  loginInputSchema,
  registerInputSchema,
  verifyEmailInputSchema,
} from '@hub/shared';
import { requireAuth } from '../../core/middleware/auth-jwt';
import { AppError } from '../../core/errors/app-error';
import { authRateLimit, userRateLimit } from '../../core/middleware/rate-limit';
import { validateBody } from '../../core/middleware/validate';
import * as controller from './auth.controller';
import {
  RESEND_HOURLY_CAP,
  RESEND_WINDOW_MS,
  isEmailVerified,
  resendCooldownSeconds,
  type VerificationMailOptions,
} from './email-verification.service';
import type { GoogleVerifier } from './google-verifier';

const REFRESH_LIMIT_FACTOR = 10;

/** 429 con los segundos que faltan si el último mail se mandó hace menos de 60 s. */
async function resendCooldown(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const seconds = await resendCooldownSeconds(req.userId!);
    if (seconds > 0) {
      res.setHeader('Retry-After', String(seconds));
      throw new AppError(429, 'RATE_LIMITED', 'Esperá un minuto antes de pedir otro email.');
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function createAuthRouter(options: {
  rateLimitMax: number;
  googleVerifier?: GoogleVerifier;
  mail: VerificationMailOptions;
}): Router {
  const router = Router();
  const limit = (name: string, factor = 1, failClosed = false) =>
    authRateLimit(name, options.rateLimitMax * factor, { failClosed });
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
    requireAuth,
    limit('resend', 1, true),
    resendCooldown,
    userRateLimit({
      name: 'resend-user',
      windowMs: RESEND_WINDOW_MS,
      max: RESEND_HOURLY_CAP,
      message: 'Pediste demasiados emails. Probá de nuevo más tarde.',
      skip: (req) => isEmailVerified(req.userId!),
      // Un envío fallido (502) no gasta uno de los reenvíos por hora.
      skipFailedRequests: true,
      failClosed: true,
    }),
    controller.resend(options.mail),
  );
  return router;
}
