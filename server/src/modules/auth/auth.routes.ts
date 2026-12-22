import { ipKeyGenerator } from 'express-rate-limit';
import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import {
  demoInputSchema,
  forgotPasswordInputSchema,
  googleAuthInputSchema,
  loginInputSchema,
  registerInputSchema,
  resetPasswordInputSchema,
  verifyEmailInputSchema,
} from '@hub/shared';
import { requireAuth } from '../../core/middleware/auth-jwt';
import { AppError, ServiceUnavailableError } from '../../core/errors/app-error';
import { DemoAccountError, rejectDemo } from '../../core/middleware/reject-demo';
import { authRateLimit, refundRateLimit, userRateLimit } from '../../core/middleware/rate-limit';
import { validateBody } from '../../core/middleware/validate';
import * as controller from './auth.controller';
import type { ForgotLocals } from './auth.controller';
import {
  RESEND_COOLDOWN_MESSAGE,
  RESEND_HOURLY_CAP,
  RESEND_WINDOW_MS,
  isEmailVerified,
  resendCooldownSeconds,
  type VerificationMailOptions,
} from './email-verification.service';
import type { GoogleVerifier } from './google-verifier';
import {
  RESET_HOURLY_CAP,
  RESET_WINDOW_MS,
  findResetAccount,
  isInResetCooldown,
} from './password-reset.service';

const REFRESH_LIMIT_FACTOR = 10;
const DEMO_RATE_WINDOW_MS = 60 * 60 * 1000;
const DEMO_RATE_MAX = 5;
const demoRateKey = (req: Request) => ipKeyGenerator(req.ip ?? 'unknown');

/**
 * 429 con los segundos que faltan si el último mail se mandó hace menos de 60 s. Chequeo rápido
 * antes de los límites; el definitivo corre bajo el candado del usuario en `resendVerification`.
 */
async function resendCooldown(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const seconds = await resendCooldownSeconds(req.userId!);
    if (seconds > 0) {
      res.setHeader('Retry-After', String(seconds));
      throw new AppError(429, 'RATE_LIMITED', RESEND_COOLDOWN_MESSAGE);
    }
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Busca la cuenta del pedido de recuperación y marca si está en espera de 60 s. Nunca corta ni
 * cambia la respuesta: sin cuenta o en espera, el controlador igual contesta lo mismo sin enviar.
 */
async function forgotAccount(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const locals = res.locals as ForgotLocals;
    locals.resetAccount = await findResetAccount(req.body.email);
    if (locals.resetAccount?.demoExpiresAt) throw new DemoAccountError();
    if (locals.resetAccount) {
      // Si falla la consulta de la espera, se calla igual que un límite: no se envía ni se avisa.
      locals.resetThrottled = await isInResetCooldown(locals.resetAccount.id).catch(() => true);
    }
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Si el contador por cuenta falla (503 del limitador), no se envía pero tampoco se corta: un 503
 * solo para cuentas existentes revelaría que existen. El limitador ya dejó el log del evento.
 */
function silentOnStoreFailure(limiter: RequestHandler): RequestHandler {
  return (req, res, next) => {
    limiter(req, res, (err?: unknown) => {
      if (err instanceof ServiceUnavailableError) {
        (res.locals as ForgotLocals).resetThrottled = true;
        next();
        return;
      }
      next(err);
    });
  };
}

export function createAuthRouter(options: {
  rateLimitMax: number;
  googleVerifier?: GoogleVerifier;
  mail: VerificationMailOptions;
  now: () => Date;
  /** Tope de cuentas demo vigentes (CU-19); por defecto 200. */
  demoMaxActive?: number;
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
  router.post(
    '/demo',
    userRateLimit({
      name: 'demo',
      windowMs: DEMO_RATE_WINDOW_MS,
      max: DEMO_RATE_MAX,
      message: 'Ya creaste varias cuentas demo. Probá de nuevo en un rato.',
      key: demoRateKey,
      failClosed: true,
    }),
    validateBody(demoInputSchema),
    controller.demo({
      now: options.now,
      refundAttempt: (req) => refundRateLimit('demo', demoRateKey(req)),
      ...(options.demoMaxActive !== undefined ? { maxActive: options.demoMaxActive } : {}),
    }),
  );
  router.post('/login', limit('login'), validateBody(loginInputSchema), controller.login);
  router.post(
    '/google',
    limit('google'),
    validateBody(googleAuthInputSchema),
    controller.google(options.googleVerifier),
  );
  // El client llama a refresh en cada carga de página: tolera 10 veces más que login/registro.
  router.post('/refresh', limit('refresh', REFRESH_LIMIT_FACTOR), controller.refresh(options.now));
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
    rejectDemo,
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
  router.post(
    '/forgot-password',
    limit('forgot', 1, true),
    validateBody(forgotPasswordInputSchema),
    forgotAccount,
    // Tope por cuenta (5 por hora): excedido no se avisa, solo se deja de enviar.
    silentOnStoreFailure(
      userRateLimit({
        name: 'forgot-user',
        windowMs: RESET_WINDOW_MS,
        max: RESET_HOURLY_CAP,
        message: '',
        key: (_req, res) => (res.locals as ForgotLocals).resetAccount!.id,
        skip: (_req, res) => {
          const locals = res.locals as ForgotLocals;
          return !locals.resetAccount || !!locals.resetThrottled;
        },
        onLimit: (_req, res, next) => {
          (res.locals as ForgotLocals).resetThrottled = true;
          // La librería fija Retry-After antes de llamar acá: revelaría que la cuenta existe.
          res.removeHeader('Retry-After');
          next();
        },
        hideHeaders: true,
        // Un envío fallido no gasta uno de los 5 pedidos por hora.
        skipFailedRequests: true,
        requestWasSuccessful: (_req, res) => !(res.locals as ForgotLocals).resetSendFailed,
        failClosed: true,
      }),
    ),
    controller.forgotPassword(options.mail),
  );
  router.post(
    '/reset-password',
    limit('reset'),
    validateBody(resetPasswordInputSchema),
    controller.resetPasswordHandler,
  );
  return router;
}
