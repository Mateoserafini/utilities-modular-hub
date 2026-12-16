import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { RESET_TOKEN_TTL_MINUTES } from '@hub/shared';
import { getDb } from '../../config/db';
import { AppError } from '../../core/errors/app-error';
import * as repo from './auth.repository';
import { logSendFailure, type VerificationMailOptions } from './email-verification.service';
import { passwordResetEmail, type Mailer } from './mailer';
import { hashPassword } from './password';
import { hashToken } from './tokens';

export const RESET_TOKEN_TTL_MS = RESET_TOKEN_TTL_MINUTES * 60 * 1000;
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

/**
 * Guarda el token nuevo, manda el mail y, solo si salió, borra los anteriores del usuario. Si el
 * envío falla se borra el nuevo y los anteriores siguen sirviendo: un mail enviado nunca lleva un
 * link que no se guardó.
 */
async function sendAndIssue(mailer: Mailer, appUrl: string, user: ResetUser): Promise<boolean> {
  // El candado por usuario (vive lo que la transacción) evita que dos pedidos simultáneos guarden
  // un token cada uno y después se borren mutuamente: el que no lo consigue no envía nada. La
  // transacción solo sostiene el candado y repite la espera; el token se guarda fuera de ella para
  // que ya sirva apenas sale el mail.
  return getDb().transaction(async (tx) => {
    const { rows } = await tx.execute<{ locked: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtextextended(${`password-reset:${user.id}`}, 0)) as locked`,
    );
    if (!rows[0]?.locked) return false;
    const issuedAt = await repo.findPasswordResetTokenCreatedAt(tx, user.id);
    if (issuedAt && issuedAt.getTime() + RESET_COOLDOWN_MS > Date.now()) return false;
    await issueAndSend(mailer, appUrl, user);
    return true;
  });
}

async function issueAndSend(mailer: Mailer, appUrl: string, user: ResetUser): Promise<void> {
  const db = getDb();
  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const now = Date.now();
  await repo.insertPasswordResetToken(db, {
    userId: user.id,
    tokenHash,
    createdAt: new Date(now),
    expiresAt: new Date(now + RESET_TOKEN_TTL_MS),
  });
  try {
    await mailer(passwordResetEmail(user, `${appUrl}/reset-password?token=${token}`));
  } catch (err) {
    // Si el borrado también falla, el token nuevo no lo conoce nadie: vence solo.
    await repo.deletePasswordResetToken(db, tokenHash).catch(() => undefined);
    throw err;
  }
  try {
    await repo.deleteOtherPasswordResetTokens(db, user.id, tokenHash);
  } catch (err) {
    // El mail ya salió con un link guardado y válido: no se borra, solo se avisa.
    logSendFailure('auth.password_reset.cleanup_failed', user.id, err);
  }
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
    return await sendAndIssue(options.mailer, options.appUrl, user);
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
