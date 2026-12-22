import { getDb, type Tx } from '../../config/db';
import { ConflictError, ForbiddenError, NotFoundError } from '../../core/errors/app-error';
import * as repo from './groups.repository';

// Acceso y permisos de Grupos (CU-22). Todo pasa por la membresía del usuario del JWT.

export interface GroupContext {
  tx: Tx;
  group: repo.GroupRow;
  /** Membresía activa de quien hace el pedido. */
  me: repo.MemberRow;
}

export const isAdmin = (me: repo.MemberRow) => me.role === 'admin';

/** El mismo predicado informa `canEdit` / `canDelete` y corta con 403. */
export const canEditEntry = (me: repo.MemberRow, entry: { createdByMemberId: string }) =>
  isAdmin(me) || entry.createdByMemberId === me.id;
export const canDeleteEntry = (me: repo.MemberRow) => isAdmin(me);

export function allowOrForbid(allowed: boolean): void {
  if (!allowed) throw new ForbiddenError();
}

const UNSETTLED = 'No se puede: alguien que salió del grupo quedaría con saldo distinto de cero.';

/** Solo para mutaciones que no pueden cambiar saldos ni hacer que alguien salga del grupo. */
export const SKIP_SETTLED_CHECK = null;

/** Mensaje del `409` si la invariante no se cumple, o `SKIP_SETTLED_CHECK` para no comprobarla. */
export type SettledCheck = string | typeof SKIP_SETTLED_CHECK;

/** Invariante de CU-22: quien salió tiene saldo exactamente cero en las dos monedas. */
async function assertFormerMembersSettled(
  tx: Tx,
  groupId: string,
  message: string,
): Promise<void> {
  const balances = await repo.netBalances(tx, [groupId]);
  if (balances.some((row) => row.left && row.net !== '0.00')) throw new ConflictError(message);
}

/**
 * Única puerta de las mutaciones: en una transacción bloquea la fila del grupo (siempre primero,
 * así no hay interbloqueos), carga la membresía, corre `run` y comprueba la invariante (salvo que
 * se pida saltearla); cualquier error deshace todo. Cada sentencia posterior al candado ve lo que ya
 * confirmaron las anteriores.
 */
export function withLockedGroup<T>(
  userId: string,
  groupId: string,
  missing: () => Error,
  run: (ctx: { tx: Tx; group: repo.GroupRow; membership?: repo.MemberRow }) => Promise<T>,
  settled: SettledCheck = UNSETTLED,
): Promise<T> {
  return getDb().transaction(async (tx) => {
    const group = await repo.lockGroup(tx, groupId);
    if (!group) throw missing();
    const membership = await repo.findMembership(tx, group.id, userId);
    const result = await run({ tx, group, membership });
    if (settled !== SKIP_SETTLED_CHECK) await assertFormerMembersSettled(tx, group.id, settled);
    return result;
  });
}

/** Grupo inexistente, no miembro y ex miembro: el mismo 404. */
function assertActive(member: repo.MemberRow | undefined): repo.MemberRow {
  if (!member || member.leftAt) throw new NotFoundError();
  return member;
}

export function mutateGroup<T>(
  userId: string,
  groupId: string,
  run: (ctx: GroupContext) => Promise<T>,
  settled?: SettledCheck,
): Promise<T> {
  return withLockedGroup(
    userId,
    groupId,
    () => new NotFoundError(),
    ({ tx, group, membership }) => run({ tx, group, me: assertActive(membership) }),
    settled,
  );
}

/** Lecturas sobre una sola foto de la base: saldos, miembros y movimientos consistentes. */
export function readSnapshot<T>(run: (tx: Tx) => Promise<T>): Promise<T> {
  return getDb().transaction(run, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

export function readGroup<T>(
  userId: string,
  groupId: string,
  run: (ctx: GroupContext) => Promise<T>,
): Promise<T> {
  return readSnapshot(async (tx) => {
    const group = await repo.findGroup(tx, groupId);
    if (!group) throw new NotFoundError();
    const me = assertActive(await repo.findMembership(tx, group.id, userId));
    return run({ tx, group, me });
  });
}
