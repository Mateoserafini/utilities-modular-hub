import { MODULE_KEYS, type Me, type ModuleKey, type UpdateMeInput } from '@hub/shared';
import { getDb, type Executor } from '../../config/db';
import { UnauthorizedError } from '../../shared/errors/app-error';
import { toPublicUser } from './user.mapper';
import * as repo from './users.repository';

async function buildMe(db: Executor, userId: string): Promise<Me> {
  const user = await repo.findUser(db, userId);
  // Token válido pero usuario inexistente: se trata como sesión inválida.
  if (!user) throw new UnauthorizedError();
  const rows = await repo.listModules(db, userId);
  const enabledByKey = new Map(rows.map((r) => [r.key, r.enabled]));
  return {
    user: toPublicUser(user),
    modules: MODULE_KEYS.map((key) => ({ key, enabled: enabledByKey.get(key) ?? true })),
  };
}

export function getMe(userId: string): Promise<Me> {
  return buildMe(getDb(), userId);
}

export async function updateMe(userId: string, changes: UpdateMeInput): Promise<Me> {
  const db = getDb();
  if (!(await repo.updateUser(db, userId, changes))) throw new UnauthorizedError();
  return buildMe(db, userId);
}

export async function setModuleEnabled(
  userId: string,
  key: ModuleKey,
  enabled: boolean,
): Promise<Me> {
  const db = getDb();
  if (!(await repo.findUser(db, userId))) throw new UnauthorizedError();
  await repo.setModule(db, userId, key, enabled);
  return buildMe(db, userId);
}

export async function setAvatar(userId: string, avatarUrl: string): Promise<Me> {
  const db = getDb();
  if (!(await repo.setAvatarUrl(db, userId, avatarUrl))) throw new UnauthorizedError();
  return buildMe(db, userId);
}
