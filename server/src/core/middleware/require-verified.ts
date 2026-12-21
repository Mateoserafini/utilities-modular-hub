import type { RequestHandler } from 'express';
import { getDb } from '../../config/db';
import { findUserById } from '../../modules/auth/auth.repository';
import { EmailNotVerifiedError, UnauthorizedError } from '../errors/app-error';
import { getUserId } from './auth-jwt';

/**
 * Va después de `requireAuth` en los routers privados. Lee `email_verified` de la DB en cada
 * request (no es un claim del JWT, así nunca queda desactualizado). Si el usuario ya no existe
 * (p. ej. cuenta demo purgada con JWT aún vigente), corta con 401.
 */
export const requireVerified: RequestHandler = async (req, _res, next) => {
  const user = await findUserById(getDb(), getUserId(req));
  if (!user) throw new UnauthorizedError();
  if (user.demoExpiresAt && user.demoExpiresAt.getTime() <= Date.now()) {
    throw new UnauthorizedError();
  }
  if (!user.emailVerified) throw new EmailNotVerifiedError();
  next();
};
