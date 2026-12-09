import { eq, sql } from 'drizzle-orm';
import type { ModuleKey, UpdateMeInput } from '@hub/shared';
import type { Executor } from '../../config/db';
import { userModules, users } from '../../db/schema';

export async function findUser(db: Executor, userId: string) {
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  return row;
}

export async function updateUser(db: Executor, userId: string, changes: UpdateMeInput) {
  const [row] = await db
    .update(users)
    .set({ ...changes, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning();
  return row;
}

export async function setAvatarUrl(db: Executor, userId: string, avatarUrl: string) {
  const [row] = await db
    .update(users)
    .set({ avatarUrl, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  return row;
}

export async function listModules(db: Executor, userId: string) {
  return db
    .select({ key: userModules.moduleKey, enabled: userModules.enabled })
    .from(userModules)
    .where(eq(userModules.userId, userId));
}

export async function setModule(
  db: Executor,
  userId: string,
  moduleKey: ModuleKey,
  enabled: boolean,
) {
  await db
    .insert(userModules)
    .values({ userId, moduleKey, enabled })
    .onConflictDoUpdate({
      target: [userModules.userId, userModules.moduleKey],
      set: { enabled, updatedAt: sql`now()` },
    });
}
