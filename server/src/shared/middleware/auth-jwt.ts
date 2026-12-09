import type { Request, RequestHandler } from 'express';
import { verifyAccessToken } from '../../modules/auth/tokens';
import { UnauthorizedError } from '../errors/app-error';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

/** userId sale solo del JWT verificado, nunca del body ni de la query. */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization;
  const match = header?.match(/^Bearer (.+)$/);
  if (!match?.[1]) throw new UnauthorizedError();
  try {
    req.userId = await verifyAccessToken(match[1]);
  } catch {
    throw new UnauthorizedError();
  }
  next();
};

export function getUserId(req: Request): string {
  if (!req.userId) throw new UnauthorizedError();
  return req.userId;
}
