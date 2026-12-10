import { and, eq, isNull } from 'drizzle-orm';
import { MODULE_KEYS } from '@hub/shared';
import type { Executor } from '../../config/db';
import { expenseCategories, refreshTokens, userModules, users } from '../../db/schema';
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
): Promise<UserRow> {
  const [row] = await db
    .update(users)
    .set({ googleId, emailVerified: true, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning();
  return row!;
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
  },
): Promise<UserRow> {
  const [row] = await db.insert(users).values(values).returning();
  return row!;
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
export async function revokeRefreshToken(db: Executor, tokenHash: string): Promise<boolean> {
  const rows = await db
    .update(refreshTokens)
    .set({ revokedAt: new Date() })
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
