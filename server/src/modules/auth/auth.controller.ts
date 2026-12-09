import type { Request, Response } from 'express';
import type { AuthResponse } from '@hub/shared';
import { REFRESH_COOKIE, clearRefreshCookie, setRefreshCookie } from './auth.cookies';
import {
  loginUser,
  logoutSession,
  refreshSession,
  registerUser,
  type Session,
} from './auth.service';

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

export async function logout(req: Request, res: Response): Promise<void> {
  await logoutSession(refreshCookie(req));
  clearRefreshCookie(res);
  res.status(204).end();
}
