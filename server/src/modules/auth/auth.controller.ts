import type { Request, Response } from 'express';
import type { AuthResponse } from '@hub/shared';
import { setRefreshCookie } from './auth.cookies';
import { registerUser, type Session } from './auth.service';

function sendSession(res: Response, status: number, session: Session): void {
  setRefreshCookie(res, session.refreshToken.token, session.refreshToken.expiresAt);
  const body: AuthResponse = { data: { user: session.user, accessToken: session.accessToken } };
  res.status(status).json(body);
}

export async function register(req: Request, res: Response): Promise<void> {
  sendSession(res, 201, await registerUser(req.body));
}
