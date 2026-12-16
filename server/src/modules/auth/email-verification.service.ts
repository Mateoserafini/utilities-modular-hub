import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { getDb, type Tx } from '../../config/db';
import {
  AppError,
  ServiceUnavailableError,
  UnauthorizedError,
  UpstreamError,
} from '../../core/errors/app-error';
import * as repo from './auth.repository';
import { MailerError, type Mailer, verificationEmail } from './mailer';
import { hashToken } from './tokens';

export const VERIFICATION_TOKEN_TTL_MS = 60 * 60 * 1000;
export const RESEND_COOLDOWN_MS = 60 * 1000;
export const RESEND_HOURLY_CAP = 5;
export const RESEND_WINDOW_MS = 60 * 60 * 1000;

export interface VerificationMailOptions {
  /** Sin mailer (sin RESEND_API_KEY fuera de desarrollo) no se emiten tokens. */
  mailer?: Mailer;
  /** Origen del client, sin barra final. */
  appUrl: string;
  /** En producción, registrarse sin mailer deja un aviso en los logs. */
  warnWithoutMailer?: boolean;
}

const INVALID_TOKEN = 'El link de verificación no es válido o venció. Pedí uno nuevo.';
export const RESEND_COOLDOWN_MESSAGE = 'Esperá un minuto antes de pedir otro email.';
const MAILER_MISSING = 'El envío de emails no está configurado.';

/** Log de un envío fallido: solo evento, usuario y motivo; nunca el token ni el contenido del mail. */
export function logSendFailure(
  event:
    | 'auth.verification.send_failed'
    | 'auth.password_reset.send_failed'
    | 'auth.password_reset.cleanup_failed',
  userId: string,
  err: unknown,
): void {
  const reason = err instanceof MailerError ? err.message : (err as Error)?.name;
  console.error(JSON.stringify({ event, userId, reason }));
}

/**
 * Manda el mail con un token nuevo y recién entonces lo guarda (invalida los anteriores):
 * si el envío falla, el token anterior sigue válido y la espera de reenvío no se reinicia.
 */
async function sendAndIssue(
  mailer: Mailer,
  appUrl: string,
  user: { id: string; email: string; name: string },
  /** Transacción ya abierta (reenvío, con el candado del usuario); sin ella se abre una propia. */
  tx?: Tx,
): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const link = `${appUrl}/verify-email?token=${token}`;
  await mailer(verificationEmail(user, link));
  const now = Date.now();
  const replace = (executor: Tx) =>
    repo.replaceVerificationToken(executor, {
      userId: user.id,
      tokenHash: hashToken(token),
      // createdAt con el mismo reloj que el cooldown de reenvío.
      createdAt: new Date(now),
      expiresAt: new Date(now + VERIFICATION_TOKEN_TTL_MS),
    });
  await (tx ? replace(tx) : getDb().transaction(replace));
}

/** Pedido de reenvío dentro de la espera de 60 s; el controlador lo traduce a 429 con `Retry-After`. */
export class ResendCooldownError extends AppError {
  constructor(readonly retryAfterSeconds: number) {
    super(429, 'RATE_LIMITED', RESEND_COOLDOWN_MESSAGE);
  }
}

function cooldownSecondsFrom(issuedAt: Date | undefined): number {
  if (!issuedAt) return 0;
  const leftMs = issuedAt.getTime() + RESEND_COOLDOWN_MS - Date.now();
  return leftMs > 0 ? Math.ceil(leftMs / 1000) : 0;
}

/**
 * Mail de verificación al registrarse, dentro de la request y después de confirmar el usuario.
 * Nunca falla: si el envío falla, el registro sigue y el usuario puede pedir otro mail.
 * El log no incluye el token ni el contenido del mail.
 */
export async function sendVerificationAfterRegister(
  user: { id: string; email: string; name: string },
  options: VerificationMailOptions,
): Promise<void> {
  if (!options.mailer) {
    if (options.warnWithoutMailer) {
      console.warn(JSON.stringify({ event: 'auth.verification.mailer_missing', userId: user.id }));
    }
    return;
  }
  try {
    await sendAndIssue(options.mailer, options.appUrl, user);
  } catch (err) {
    logSendFailure('auth.verification.send_failed', user.id, err);
  }
}

export async function resendVerification(
  userId: string,
  options: VerificationMailOptions,
): Promise<void> {
  const { mailer } = options;
  if (!mailer) throw new ServiceUnavailableError(MAILER_MISSING);
  try {
    // La espera, el envío y el reemplazo del token van bajo un candado por usuario que vive lo que
    // la transacción. Si otro reenvío ya lo tiene (está enviando), este no espera en la base
    // (podría cortarlo statement_timeout): responde la espera completa, como si ya hubiera salido.
    await getDb().transaction(async (tx) => {
      const { rows } = await tx.execute<{ locked: boolean }>(
        sql`select pg_try_advisory_xact_lock(hashtextextended(${`resend-verification:${userId}`}, 0)) as locked`,
      );
      if (!rows[0]?.locked) throw new ResendCooldownError(Math.ceil(RESEND_COOLDOWN_MS / 1000));
      const user = await repo.findUserById(tx, userId);
      if (!user) throw new UnauthorizedError();
      if (user.emailVerified) return;
      const seconds = cooldownSecondsFrom(await repo.findVerificationTokenCreatedAt(tx, userId));
      if (seconds > 0) throw new ResendCooldownError(seconds);
      await sendAndIssue(mailer, options.appUrl, user, tx);
    });
  } catch (err) {
    if (!(err instanceof MailerError)) throw err;
    logSendFailure('auth.verification.send_failed', userId, err);
    throw new UpstreamError('No se pudo enviar el email. Probá de nuevo.');
  }
}

export async function verifyEmail(token: string): Promise<void> {
  const verified = await getDb().transaction(async (tx) => {
    const userId = await repo.consumeVerificationToken(tx, hashToken(token), new Date());
    if (!userId) return false;
    await repo.markEmailVerified(tx, userId);
    return true;
  });
  if (!verified) throw new AppError(400, 'INVALID_TOKEN', INVALID_TOKEN);
}

/** Segundos que faltan para poder pedir otro mail (0 si ya se puede), desde el token vigente. */
export async function resendCooldownSeconds(userId: string): Promise<number> {
  return cooldownSecondsFrom(await repo.findVerificationTokenCreatedAt(getDb(), userId));
}

/** Verdadero si la cuenta ya verificó el email: reenviar no hace nada ni consume el tope. */
export async function isEmailVerified(userId: string): Promise<boolean> {
  const user = await repo.findUserById(getDb(), userId);
  return user?.emailVerified ?? false;
}
