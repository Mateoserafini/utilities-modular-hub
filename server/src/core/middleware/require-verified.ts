import type { RequestHandler } from 'express';
import { getDb } from '../../config/db';
import { findUserById } from '../../modules/auth/auth.repository';
import { EmailNotVerifiedError } from '../errors/app-error';
import { getUserId } from './auth-jwt';

/**
 * Va después de `requireAuth` en los routers privados. Lee `email_verified` de la DB en cada
 * request (no es un claim del JWT, así nunca queda desactualizado). Si el usuario ya no existe,
 * deja seguir: cada ruta responde como antes.
 */
export const requireVerified: RequestHandler = async (req, _res, next) => {
  const user = await findUserById(getDb(), getUserId(req));
  if (user && !user.emailVerified) throw new EmailNotVerifiedError();
  next();
};
