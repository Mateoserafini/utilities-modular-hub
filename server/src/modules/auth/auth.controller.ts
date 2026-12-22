import type { Request, Response } from 'express';
import type { AuthResponse, MessageResponse } from '@hub/shared';
import { DemoCapError, createDemoAccount } from './demo.service';
import { REFRESH_COOKIE, clearRefreshCookie, setRefreshCookie } from './auth.cookies';
import { ServiceUnavailableError, UnauthorizedError } from '../../core/errors/app-error';
import {
  googleSignIn,
  loginUser,
  logoutSession,
  refreshSession,
  registerUser,
  type Session,
} from './auth.service';
import type { GoogleIdentity, GoogleVerifier } from './google-verifier';
import { getUserId } from '../../core/middleware/auth-jwt';
import {
  ResendCooldownError,
  resendVerification,
  sendVerificationAfterRegister,
  verifyEmail,
  type VerificationMailOptions,
} from './email-verification.service';
import {
  FORGOT_PASSWORD_MESSAGE,
  RESET_DONE_MESSAGE,
  resetPassword,
  sendPasswordReset,
} from './password-reset.service';
import type { UserRow } from './auth.repository';

function sendSession(res: Response, status: number, session: Session): void {
  setRefreshCookie(res, session.refreshToken.token, session.refreshToken.expiresAt);
  const body: AuthResponse = { data: { user: session.user, accessToken: session.accessToken } };
  res.status(status).json(body);
}

function refreshCookie(req: Request): string | undefined {
  const value: unknown = req.cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function register(mail: VerificationMailOptions) {
  return async (req: Request, res: Response): Promise<void> => {
    const session = await registerUser(req.body);
    await sendVerificationAfterRegister(session.user, mail);
    sendSession(res, 201, session);
  };
}

export function demo(options: {
  now: () => Date;
  maxActive?: number;
  /** Devuelve el intento del límite por IP. */
  refundAttempt: (req: Request) => Promise<void>;
}) {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      const session = await createDemoAccount(req.body, {
        now: options.now(),
        ...(options.maxActive !== undefined ? { maxActive: options.maxActive } : {}),
      });
      sendSession(res, 201, session);
    } catch (err) {
      // El tope global no es culpa de quien pide: ese intento no cuenta.
      if (err instanceof DemoCapError) await options.refundAttempt(req);
      throw err;
    }
  };
}

export async function verify(req: Request, res: Response): Promise<void> {
  await verifyEmail(req.body.token);
  res.json({ data: { emailVerified: true } });
}

/** Lo que `forgotAccount` deja para el límite por cuenta y el controlador (nunca sale en la respuesta). */
export interface ForgotLocals {
  resetAccount?: UserRow;
  resetThrottled?: boolean;
  resetSendFailed?: boolean;
}

/**
 * Responde siempre lo mismo, exista o no la cuenta y se haya enviado o no el mail
 * (los límites por cuenta están antes y solo marcan `resetThrottled`).
 */
export function forgotPassword(mail: VerificationMailOptions) {
  return async (_req: Request, res: Response): Promise<void> => {
    const locals = res.locals as ForgotLocals;
    if (locals.resetAccount && !locals.resetThrottled) {
      locals.resetSendFailed = !(await sendPasswordReset(locals.resetAccount, mail));
    }
    const body: MessageResponse = { data: { message: FORGOT_PASSWORD_MESSAGE } };
    res.status(202).json(body);
  };
}

export async function resetPasswordHandler(req: Request, res: Response): Promise<void> {
  await resetPassword(req.body.token, req.body.password);
  const body: MessageResponse = { data: { message: RESET_DONE_MESSAGE } };
  res.json(body);
}

export function resend(mail: VerificationMailOptions) {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      await resendVerification(getUserId(req), mail);
    } catch (err) {
      if (err instanceof ResendCooldownError) {
        res.setHeader('Retry-After', String(err.retryAfterSeconds));
      }
      throw err;
    }
    res.status(204).end();
  };
}

export async function login(req: Request, res: Response): Promise<void> {
  sendSession(res, 200, await loginUser(req.body));
}

export function refresh(now: () => Date) {
  return async (req: Request, res: Response): Promise<void> => {
    try {
      sendSession(res, 200, await refreshSession(refreshCookie(req), now));
    } catch (err) {
      if (err instanceof UnauthorizedError) clearRefreshCookie(res);
      throw err;
    }
  };
}

export function google(verifier: GoogleVerifier | undefined) {
  return async (req: Request, res: Response): Promise<void> => {
    if (!verifier) throw new ServiceUnavailableError('El inicio con Google no está configurado.');
    let identity: GoogleIdentity;
    try {
      identity = await verifier(req.body.idToken);
    } catch {
      throw new UnauthorizedError('No se pudo iniciar sesión con Google.');
    }
    const { session, created } = await googleSignIn(identity, req.body.timezone);
    sendSession(res, created ? 201 : 200, session);
  };
}

export async function logout(req: Request, res: Response): Promise<void> {
  await logoutSession(refreshCookie(req));
  clearRefreshCookie(res);
  res.status(204).end();
}
