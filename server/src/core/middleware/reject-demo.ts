import type { RequestHandler } from 'express';
import { getDb } from '../../config/db';
import { findUserById } from '../../modules/auth/auth.repository';
import { ForbiddenError } from '../errors/app-error';
import { getUserId } from './auth-jwt';

export const DEMO_FORBIDDEN_MESSAGE =
  'Esta función no está disponible en la cuenta demo. Creá una cuenta para usarla.';

export class DemoAccountError extends ForbiddenError {
  constructor() {
    super('DEMO_ACCOUNT', DEMO_FORBIDDEN_MESSAGE);
  }
}

/**
 * Va después de `requireAuth`: una cuenta demo (CU-19) no puede usar funciones que sacan datos de
 * la base (Cloudinary, mails). Si el usuario ya no existe, deja seguir: cada ruta responde como antes.
 */
export const rejectDemo: RequestHandler = async (req, _res, next) => {
  const user = await findUserById(getDb(), getUserId(req));
  if (user?.demoExpiresAt) throw new DemoAccountError();
  next();
};
