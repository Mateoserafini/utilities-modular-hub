import type { Request, Response } from 'express';
import type { AuthResponse } from '@hub/shared';
import { REFRESH_COOKIE, clearRefreshCookie, setRefreshCookie } from './auth.cookies';
import { ServiceUnavailableError, UnauthorizedError } from '../../shared/errors/app-error';
import {
  googleSignIn,
  loginUser,
  logoutSession,
  refreshSession,
  registerUser,
  type Session,
} from './auth.service';
import type { GoogleIdentity, GoogleVerifier } from './google-verifier';

function sendSession(res: Response, status: number, session: Session): void {
  setRefreshCookie(res, session.refreshToken.token, session.refreshToken.expiresAt);
  const body: AuthResponse = { data: { user: session.user, accessToken: session.accessToken } };
  res.status(status).json(body);
}

function refreshCookie(req: Request): string | undefined {
  const value: unknown = req.cookies?.[REFRESH_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export async function register(req: Request, res: Response): Promise<void> {
  sendSession(res, 201, await registerUser(req.body));
}

export async function login(req: Request, res: Response): Promise<void> {
  sendSession(res, 200, await loginUser(req.body));
}

export async function refresh(req: Request, res: Response): Promise<void> {
  try {
    sendSession(res, 200, await refreshSession(refreshCookie(req)));
  } catch (err) {
    clearRefreshCookie(res);
    throw err;
  }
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
