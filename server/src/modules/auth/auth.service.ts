import type { LoginInput, PublicUser, RegisterInput } from '@hub/shared';
import { type Executor, getDb, isUniqueViolation } from '../../config/db';
import { ConflictError, UnauthorizedError } from '../../core/errors/app-error';
import { DEFAULT_CATEGORIES, type CategorySeed } from '../expenses/default-categories';
import { toPublicUser } from '../users/user.mapper';
import * as repo from './auth.repository';
import type { GoogleIdentity } from './google-verifier';
import { hashPassword, verifyPassword } from './password';
import { hashToken, signAccessToken, signRefreshToken, verifyRefreshToken } from './tokens';

export interface Session {
  user: PublicUser;
  accessToken: string;
  refreshToken: { token: string; expiresAt: Date };
}

export async function issueSession(
  db: Executor,
  user: repo.UserRow,
  now: Date = new Date(),
): Promise<Session> {
  // Sin cron: al emitir una sesión se borran los tokens vencidos de este usuario.
  await repo.deleteExpiredRefreshTokens(db, user.id, now);
  // Una cuenta demo nunca tiene una sesión que sobreviva a su vencimiento (CU-19).
  const cap = user.demoExpiresAt ?? undefined;
  const accessToken = await signAccessToken(user.id, cap);
  const refreshToken = await signRefreshToken(user.id, cap);
  await repo.insertRefreshToken(db, {
    userId: user.id,
    tokenHash: hashToken(refreshToken.token),
    expiresAt: refreshToken.expiresAt,
  });
  return { user: toPublicUser(user), accessToken, refreshToken };
}

const DUPLICATE_EMAIL = 'Ya existe una cuenta con ese email.';

export async function registerUser(
  input: RegisterInput,
  options: { defaultCategories?: readonly CategorySeed[] } = {},
): Promise<Session> {
  const db = getDb();
  if (await repo.findUserByEmail(db, input.email)) throw new ConflictError(DUPLICATE_EMAIL);

  const passwordHash = await hashPassword(input.password);
  try {
    return await db.transaction(async (tx) => {
      const user = await repo.insertUser(tx, {
        name: input.name,
        email: input.email,
        passwordHash,
        ...(input.timezone ? { timezone: input.timezone } : {}),
      });
      await repo.seedUserDefaults(tx, user.id, options.defaultCategories ?? DEFAULT_CATEGORIES);
      return issueSession(tx, user);
    });
  } catch (err) {
    if (isUniqueViolation(err, 'users_email_unique')) throw new ConflictError(DUPLICATE_EMAIL);
    throw err;
  }
}

const INVALID_CREDENTIALS = 'Email o contraseña incorrectos.';
const INVALID_SESSION = 'La sesión expiró. Volvé a iniciar sesión.';
/** Un refresh rotado hace menos de esto se acepta otra vez (respuesta abortada, dos pestañas). */
const REUSE_GRACE_MS = 30_000;

let dummyHash: Promise<string> | undefined;

/** Compara contra un hash descartable para que el tiempo de respuesta no revele si el email existe. */
async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hashPassword('dummy-password-for-timing');
  await verifyPassword(password, await dummyHash);
}

export async function loginUser(input: LoginInput): Promise<Session> {
  const db = getDb();
  const user = await repo.findUserByEmail(db, input.email);
  if (!user?.passwordHash) {
    await burnPasswordCheck(input.password);
    throw new UnauthorizedError(INVALID_CREDENTIALS);
  }
  if (!(await verifyPassword(input.password, user.passwordHash))) {
    throw new UnauthorizedError(INVALID_CREDENTIALS);
  }
  return issueSession(db, user);
}

export async function refreshSession(
  token: string | undefined,
  now: () => Date = () => new Date(),
): Promise<Session> {
  if (!token) throw new UnauthorizedError(INVALID_SESSION);
  try {
    await verifyRefreshToken(token);
  } catch {
    throw new UnauthorizedError(INVALID_SESSION);
  }

  const db = getDb();
  const tokenHash = hashToken(token);
  const stored = await repo.findRefreshToken(db, tokenHash);
  if (!stored) throw new UnauthorizedError(INVALID_SESSION);

  const currentTime = now();
  // Vencido: 401 sin tratarlo como robo. En la práctica no llega acá: el `exp` del JWT cae
  // menos de 1 s antes que `expires_at`, así que `verifyRefreshToken` ya lo rechazó.
  if (stored.expiresAt.getTime() <= currentTime.getTime()) {
    throw new UnauthorizedError(INVALID_SESSION);
  }

  const outcome = await db.transaction(async (tx): Promise<RefreshOutcome> => {
    const rotatedNow = await repo.revokeRefreshToken(tx, tokenHash, currentTime);
    if (!rotatedNow) {
      const current = await repo.findRefreshToken(tx, tokenHash);
      // La fila desapareció después de leerla: un logout simultáneo la borró (o se cerró la
      // familia). No es reuso, así que no se cierran las demás sesiones.
      if (!current) return { kind: 'gone' };
      // Si otro pedido ya lo rotó (navegación que abortó la respuesta, dos pestañas), se acepta
      // dentro de la ventana de gracia. Fuera de ella es reuso: posible robo.
      if (
        !current.revokedAt ||
        currentTime.getTime() - current.revokedAt.getTime() >= REUSE_GRACE_MS
      ) {
        return { kind: 'reuse' };
      }
    }
    const user = await repo.findUserById(tx, stored.userId);
    if (!user) return { kind: 'gone' };
    return {
      kind: 'session',
      session: await issueSession(tx, user, currentTime),
      graceReuse: !rotatedNow,
    };
  });
  if (outcome.kind === 'session') {
    if (outcome.graceReuse) logAuthEvent('auth.refresh.grace_reuse', stored.userId);
    return outcome.session;
  }
  if (outcome.kind === 'reuse') {
    // Reuso fuera de la ventana: se cierran todas las sesiones del usuario.
    logAuthEvent('auth.refresh.reuse_detected', stored.userId);
    await repo.deleteAllRefreshTokens(db, stored.userId);
  }
  throw new UnauthorizedError(INVALID_SESSION);
}

type RefreshOutcome =
  { kind: 'session'; session: Session; graceReuse: boolean } | { kind: 'gone' } | { kind: 'reuse' };

/**
 * Evento de seguridad como una línea JSON en los logs de la función. Nunca incluye tokens ni
 * datos personales: solo el id interno del usuario, para poder investigar y ajustar la ventana.
 */
function logAuthEvent(
  event: 'auth.refresh.grace_reuse' | 'auth.refresh.reuse_detected',
  userId: string,
) {
  console.warn(JSON.stringify({ event, userId }));
}

export async function logoutSession(token: string | undefined): Promise<void> {
  if (token) await repo.deleteRefreshToken(getDb(), hashToken(token));
}

const GOOGLE_REJECTED = 'No se pudo iniciar sesión con Google.';

export async function googleSignIn(
  identity: GoogleIdentity,
  timezone?: string,
): Promise<{ session: Session; created: boolean }> {
  const db = getDb();

  const byGoogleId = await repo.findUserByGoogleId(db, identity.googleId);
  if (byGoogleId) return { session: await issueSession(db, byGoogleId), created: false };

  const byEmail = await repo.findUserByEmail(db, identity.email);
  if (byEmail) {
    // El email ya está atado a otra cuenta de Google: no se re-vincula en silencio.
    if (byEmail.googleId) {
      // Misma cuenta de Google: otro pedido simultáneo la creó entre las dos búsquedas.
      if (byEmail.googleId === identity.googleId) {
        return { session: await issueSession(db, byEmail), created: false };
      }
      throw new UnauthorizedError(GOOGLE_REJECTED);
    }
    // Una cuenta con contraseña que nunca verificó el email pudo crearla otra persona con este
    // email: Google prueba quién es el dueño, así que esa contraseña, sesiones y tokens se anulan.
    const session = await db.transaction(async (tx) => {
      const current = await repo.findUserByIdForUpdate(tx, byEmail.id);
      if (!current || current.googleId) throw new UnauthorizedError(GOOGLE_REJECTED);
      const unverified = !current.emailVerified;
      if (unverified) {
        await repo.deleteAllRefreshTokens(tx, current.id);
        await repo.deleteVerificationTokens(tx, current.id);
        await repo.deletePasswordResetTokens(tx, current.id);
      }
      const linked = await repo.linkGoogleId(tx, current.id, identity.googleId, {
        clearPassword: unverified,
      });
      if (!linked) throw new UnauthorizedError(GOOGLE_REJECTED);
      return issueSession(tx, linked);
    });
    return { session, created: false };
  }

  try {
    const session = await db.transaction(async (tx) => {
      const user = await repo.insertUser(tx, {
        name: identity.name,
        email: identity.email,
        passwordHash: null,
        googleId: identity.googleId,
        emailVerified: true,
        ...(timezone ? { timezone } : {}),
      });
      await repo.seedUserDefaults(tx, user.id, DEFAULT_CATEGORIES);
      return issueSession(tx, user);
    });
    return { session, created: true };
  } catch (err) {
    if (
      isUniqueViolation(err, 'users_email_unique') ||
      isUniqueViolation(err, 'users_google_id_unique')
    ) {
      const existing = await repo.findUserByGoogleId(db, identity.googleId);
      if (existing) return { session: await issueSession(db, existing), created: false };
      throw new UnauthorizedError(GOOGLE_REJECTED);
    }
    throw err;
  }
}
