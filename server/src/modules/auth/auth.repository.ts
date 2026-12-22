import { and, asc, count, desc, eq, gt, inArray, isNull, lte, ne } from 'drizzle-orm';
import { DEFAULT_REMINDER_CATEGORIES, MODULE_KEYS } from '@hub/shared';
import type { Executor } from '../../config/db';
import {
  emailVerificationTokens,
  expenseCategories,
  passwordResetTokens,
  refreshTokens,
  reminderCategories,
  transactions,
  userModules,
  users,
} from '../../db/schema';
import type { CategorySeed } from '../expenses/default-categories';

export type UserRow = typeof users.$inferSelect;

export async function findUserByEmail(db: Executor, email: string): Promise<UserRow | undefined> {
  const [row] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  return row;
}

export async function findUserById(db: Executor, id: string): Promise<UserRow | undefined> {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return row;
}

export async function findUserByIdForUpdate(
  db: Executor,
  id: string,
): Promise<UserRow | undefined> {
  const [row] = await db.select().from(users).where(eq(users.id, id)).limit(1).for('update');
  return row;
}

export async function findUserByGoogleId(
  db: Executor,
  googleId: string,
): Promise<UserRow | undefined> {
  const [row] = await db.select().from(users).where(eq(users.googleId, googleId)).limit(1);
  return row;
}

export async function linkGoogleId(
  db: Executor,
  userId: string,
  googleId: string,
  options: { clearPassword?: boolean } = {},
): Promise<UserRow | undefined> {
  const [row] = await db
    .update(users)
    .set({
      googleId,
      emailVerified: true,
      updatedAt: new Date(),
      ...(options.clearPassword ? { passwordHash: null } : {}),
    })
    .where(and(eq(users.id, userId), isNull(users.googleId)))
    .returning();
  return row;
}

export async function insertUser(
  db: Executor,
  values: {
    name: string;
    email: string;
    passwordHash: string | null;
    timezone?: string;
    googleId?: string;
    emailVerified?: boolean;
    demoExpiresAt?: Date;
  },
): Promise<UserRow> {
  const [row] = await db.insert(users).values(values).returning();
  return row!;
}

/** Cuentas demo todavía vigentes (las vencidas esperan al tick que las borra y no cuentan). */
export async function countActiveDemoUsers(db: Executor, now: Date): Promise<number> {
  const [row] = await db.select({ n: count() }).from(users).where(gt(users.demoExpiresAt, now));
  return row?.n ?? 0;
}

/**
 * Borra esas cuentas demo. Elimina primero `transactions` de forma explícita para no depender del
 * orden de triggers frente a `transactions.category_id ON DELETE RESTRICT`; el resto de las tablas
 * con FK a `users` caen en cascada.
 */
export async function deleteDemoUsers(db: Executor, ids: string[]): Promise<void> {
  await db.delete(transactions).where(inArray(transactions.userId, ids));
  await db.delete(users).where(inArray(users.id, ids));
}

const DEMO_PURGE_BATCH = 100;

/** Borra un lote de cuentas demo vencidas, las más viejas primero. */
export async function deleteExpiredDemoUsers(db: Executor, now: Date): Promise<void> {
  const expired = await db
    .select({ id: users.id })
    .from(users)
    .where(lte(users.demoExpiresAt, now))
    .orderBy(asc(users.demoExpiresAt))
    .limit(DEMO_PURGE_BATCH);
  if (expired.length === 0) return;
  await deleteDemoUsers(
    db,
    expired.map((row) => row.id),
  );
}

export async function seedUserDefaults(
  db: Executor,
  userId: string,
  categories: readonly CategorySeed[],
): Promise<void> {
  await db
    .insert(userModules)
    .values(MODULE_KEYS.map((moduleKey) => ({ userId, moduleKey, enabled: true })));
  await db
    .insert(expenseCategories)
    .values(categories.map((c) => ({ ...c, userId, isDefaultSeed: true })));
  await db
    .insert(reminderCategories)
    .values(DEFAULT_REMINDER_CATEGORIES.map((c) => ({ ...c, userId })));
}

export async function insertRefreshToken(
  db: Executor,
  values: { userId: string; tokenHash: string; expiresAt: Date },
): Promise<void> {
  await db.insert(refreshTokens).values(values);
}

export async function findRefreshToken(db: Executor, tokenHash: string) {
  const [row] = await db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, tokenHash))
    .limit(1);
  return row;
}

/** Revoca el token si seguía activo. Devuelve true solo si este llamado lo revocó. */
export async function revokeRefreshToken(
  db: Executor,
  tokenHash: string,
  now: Date = new Date(),
): Promise<boolean> {
  const rows = await db
    .update(refreshTokens)
    .set({ revokedAt: now })
    .where(and(eq(refreshTokens.tokenHash, tokenHash), isNull(refreshTokens.revokedAt)))
    .returning({ id: refreshTokens.id });
  return rows.length > 0;
}

/**
 * Borra todos los refresh tokens del usuario (reuso detectado). Se borran en vez de marcarse
 * revocados para que ninguno entre en la ventana de gracia de la rotación.
 */
export async function deleteAllRefreshTokens(db: Executor, userId: string): Promise<void> {
  await db.delete(refreshTokens).where(eq(refreshTokens.userId, userId));
}

/** Borra un refresh token (logout): un token cerrado nunca entra en la ventana de gracia. */
export async function deleteRefreshToken(db: Executor, tokenHash: string): Promise<void> {
  await db.delete(refreshTokens).where(eq(refreshTokens.tokenHash, tokenHash));
}

/** Guarda un token de verificación sin tocar los anteriores del usuario. */
export async function insertVerificationToken(
  db: Executor,
  values: { userId: string; tokenHash: string; createdAt: Date; expiresAt: Date },
): Promise<void> {
  await db.insert(emailVerificationTokens).values(values);
}

export async function deleteVerificationToken(db: Executor, tokenHash: string): Promise<void> {
  await db.delete(emailVerificationTokens).where(eq(emailVerificationTokens.tokenHash, tokenHash));
}

/** Borra los tokens de verificación del usuario salvo el indicado. */
export async function deleteOtherVerificationTokens(
  db: Executor,
  userId: string,
  keepTokenHash: string,
): Promise<void> {
  await db
    .delete(emailVerificationTokens)
    .where(
      and(
        eq(emailVerificationTokens.userId, userId),
        ne(emailVerificationTokens.tokenHash, keepTokenHash),
      ),
    );
}

/** Cuándo se emitió el token vigente más reciente del usuario (registro o último reenvío). */
export async function findVerificationTokenCreatedAt(
  db: Executor,
  userId: string,
): Promise<Date | undefined> {
  const [row] = await db
    .select({ createdAt: emailVerificationTokens.createdAt })
    .from(emailVerificationTokens)
    .where(eq(emailVerificationTokens.userId, userId))
    .orderBy(desc(emailVerificationTokens.createdAt))
    .limit(1);
  return row?.createdAt;
}

/**
 * Consume un token vigente (lo borra: un solo uso) y devuelve su usuario. Uno vencido no se toca.
 * El `delete ... returning` hace que entre dos pedidos simultáneos gane solo uno.
 */
export async function consumeVerificationToken(
  db: Executor,
  tokenHash: string,
  now: Date,
): Promise<string | undefined> {
  const [row] = await db
    .delete(emailVerificationTokens)
    .where(
      and(
        eq(emailVerificationTokens.tokenHash, tokenHash),
        gt(emailVerificationTokens.expiresAt, now),
      ),
    )
    .returning({ userId: emailVerificationTokens.userId });
  return row?.userId;
}

export async function markEmailVerified(db: Executor, userId: string): Promise<void> {
  await db
    .update(users)
    .set({ emailVerified: true, updatedAt: new Date() })
    .where(eq(users.id, userId));
}

/** Borra los tokens de verificación pendientes del usuario. */
export async function deleteVerificationTokens(db: Executor, userId: string): Promise<void> {
  await db.delete(emailVerificationTokens).where(eq(emailVerificationTokens.userId, userId));
}

/**
 * Limpieza oportunista al emitir una sesión: borra solo los refresh tokens del usuario ya
 * vencidos. Los rotados (aunque estén fuera de la ventana de gracia) se conservan: hacen falta
 * para detectar su reuso como robo.
 */
export async function deleteExpiredRefreshTokens(
  db: Executor,
  userId: string,
  now: Date,
): Promise<void> {
  await db
    .delete(refreshTokens)
    .where(and(eq(refreshTokens.userId, userId), lte(refreshTokens.expiresAt, now)));
}

/** Deja un único token de recuperación vigente: borra los anteriores del usuario. */
export async function replacePasswordResetToken(
  db: Executor,
  values: { userId: string; tokenHash: string; createdAt: Date; expiresAt: Date },
): Promise<void> {
  await db.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, values.userId));
  await db.insert(passwordResetTokens).values(values);
}

/** Guarda un token de recuperación sin tocar los anteriores del usuario. */
export async function insertPasswordResetToken(
  db: Executor,
  values: { userId: string; tokenHash: string; createdAt: Date; expiresAt: Date },
): Promise<void> {
  await db.insert(passwordResetTokens).values(values);
}

export async function deletePasswordResetToken(db: Executor, tokenHash: string): Promise<void> {
  await db.delete(passwordResetTokens).where(eq(passwordResetTokens.tokenHash, tokenHash));
}

/** Borra todos los tokens de recuperación pendientes del usuario. */
export async function deletePasswordResetTokens(db: Executor, userId: string): Promise<void> {
  await db.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, userId));
}

/** Comprueba si existe un token de recuperación vigente sin consumirlo (evita bcrypt innecesario). */
export async function hasValidPasswordResetToken(
  db: Executor,
  tokenHash: string,
  now: Date,
): Promise<boolean> {
  const [row] = await db
    .select({ id: passwordResetTokens.id })
    .from(passwordResetTokens)
    .where(
      and(eq(passwordResetTokens.tokenHash, tokenHash), gt(passwordResetTokens.expiresAt, now)),
    )
    .limit(1);
  return row !== undefined;
}

/** Borra los tokens de recuperación del usuario salvo el indicado. */
export async function deleteOtherPasswordResetTokens(
  db: Executor,
  userId: string,
  keepTokenHash: string,
): Promise<void> {
  await db
    .delete(passwordResetTokens)
    .where(
      and(eq(passwordResetTokens.userId, userId), ne(passwordResetTokens.tokenHash, keepTokenHash)),
    );
}

/** Cuándo se emitió el token de recuperación más reciente del usuario. */
export async function findPasswordResetTokenCreatedAt(
  db: Executor,
  userId: string,
): Promise<Date | undefined> {
  const [row] = await db
    .select({ createdAt: passwordResetTokens.createdAt })
    .from(passwordResetTokens)
    .where(eq(passwordResetTokens.userId, userId))
    .orderBy(desc(passwordResetTokens.createdAt))
    .limit(1);
  return row?.createdAt;
}

/** Consume un token de recuperación vigente (un solo uso, atómico) y devuelve su usuario. */
export async function consumePasswordResetToken(
  db: Executor,
  tokenHash: string,
  now: Date,
): Promise<string | undefined> {
  const [row] = await db
    .delete(passwordResetTokens)
    .where(
      and(eq(passwordResetTokens.tokenHash, tokenHash), gt(passwordResetTokens.expiresAt, now)),
    )
    .returning({ userId: passwordResetTokens.userId });
  return row?.userId;
}

/** Guarda la contraseña nueva; el link del mail prueba el email, así que queda verificado. */
export async function setPasswordAndVerify(
  db: Executor,
  userId: string,
  passwordHash: string,
): Promise<void> {
  await db
    .update(users)
    .set({ passwordHash, emailVerified: true, updatedAt: new Date() })
    .where(eq(users.id, userId));
}
