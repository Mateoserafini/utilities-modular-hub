import type { PublicUser, RegisterInput } from '@hub/shared';
import { type Executor, getDb, isUniqueViolation } from '../../config/db';
import { ConflictError } from '../../shared/errors/app-error';
import { DEFAULT_CATEGORIES, type CategorySeed } from '../expenses/default-categories';
import { toPublicUser } from '../users/user.mapper';
import * as repo from './auth.repository';
import { hashPassword } from './password';
import { hashToken, signAccessToken, signRefreshToken } from './tokens';

export interface Session {
  user: PublicUser;
  accessToken: string;
  refreshToken: { token: string; expiresAt: Date };
}

async function issueSession(db: Executor, user: repo.UserRow): Promise<Session> {
  const accessToken = await signAccessToken(user.id);
  const refreshToken = await signRefreshToken(user.id);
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
    if (isUniqueViolation(err)) throw new ConflictError(DUPLICATE_EMAIL);
    throw err;
  }
}
