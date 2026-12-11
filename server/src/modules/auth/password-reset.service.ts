import { randomBytes } from 'node:crypto';
import { getDb } from '../../config/db';
import { AppError } from '../../core/errors/app-error';
import * as repo from './auth.repository';
import { logSendFailure, type VerificationMailOptions } from './email-verification.service';
import { passwordResetEmail, type Mailer } from './mailer';
import { hashPassword } from './password';
import { hashToken } from './tokens';

export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
export const RESET_COOLDOWN_MS = 60 * 1000;
export const RESET_HOURLY_CAP = 5;
export const RESET_WINDOW_MS = 60 * 60 * 1000;

export const FORGOT_PASSWORD_MESSAGE =
  'Si existe una cuenta con ese email, te mandamos un link para restablecer la contraseña.';
export const RESET_DONE_MESSAGE = 'Tu contraseña se actualizó. Iniciá sesión con la nueva.';
const INVALID_TOKEN =
  'El link para restablecer la contraseña no es válido o venció. Pedí uno nuevo.';

type ResetUser = { id: string; email: string; name: string };

export async function findResetAccount(email: string): Promise<repo.UserRow | undefined> {
  return repo.findUserByEmail(getDb(), email);
}

/** Verdadero si todavía no pasaron 60 s desde el último mail de recuperación de la cuenta. */
export async function isInResetCooldown(userId: string): Promise<boolean> {
  const issuedAt = await repo.findPasswordResetTokenCreatedAt(getDb(), userId);
  return !!issuedAt && issuedAt.getTime() + RESET_COOLDOWN_MS > Date.now();
}

/** Manda el mail y recién entonces guarda el token (invalida los anteriores). */
async function sendAndIssue(mailer: Mailer, appUrl: string, user: ResetUser): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  await mailer(passwordResetEmail(user, `${appUrl}/reset-password?token=${token}`));
  const now = Date.now();
  await getDb().transaction((tx) =>
    repo.replacePasswordResetToken(tx, {
      userId: user.id,
      tokenHash: hashToken(token),
      createdAt: new Date(now),
      expiresAt: new Date(now + RESET_TOKEN_TTL_MS),
    }),
  );
}

/**
 * Envía el mail de recuperación sin revelar nada: nunca lanza. Devuelve si el envío salió,
 * para que el límite por cuenta no cuente los intentos fallidos.
 */
export async function sendPasswordReset(
  user: ResetUser,
  options: VerificationMailOptions,
): Promise<boolean> {
  if (!options.mailer) {
    console.warn(JSON.stringify({ event: 'auth.password_reset.mailer_missing', userId: user.id }));
    return false;
  }
  try {
    await sendAndIssue(options.mailer, options.appUrl, user);
    return true;
  } catch (err) {
    logSendFailure('auth.password_reset.send_failed', user.id, err);
    return false;
  }
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const passwordHash = await hashPassword(password);
  const done = await getDb().transaction(async (tx) => {
    const userId = await repo.consumePasswordResetToken(tx, hashToken(token), new Date());
    if (!userId) return false;
    await repo.setPasswordAndVerify(tx, userId, passwordHash);
    // Se cierran todas las sesiones y los links de verificación pendientes ya no hacen falta.
    await repo.deleteAllRefreshTokens(tx, userId);
    await repo.deleteVerificationTokens(tx, userId);
    return true;
  });
  if (!done) throw new AppError(400, 'INVALID_TOKEN', INVALID_TOKEN);
}
