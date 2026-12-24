import { randomBytes } from 'node:crypto';
import {
  GROUP_CURRENCIES,
  GROUP_INVITE_INVALID_MESSAGE,
  GROUP_INVITE_TTL_DAYS,
  GROUP_MAX_ACTIVE_MEMBERS,
  simplifyGroupTransfers,
  type CreateGroupInput,
  type GroupBalance,
  type GroupCurrency,
  type GroupDetail,
  type GroupInvitation,
  type GroupInvitationPreview,
  type GroupRole,
  type GroupSummary,
} from '@hub/shared';
import { getDb, type Executor } from '../../config/db';
import { AppError, ConflictError, NotFoundError } from '../../core/errors/app-error';
import { hashToken } from '../auth/tokens';
import {
  allowOrForbid,
  isAdmin,
  mutateGroup,
  readGroup,
  readSnapshot,
  SKIP_SETTLED_CHECK,
  withLockedGroup,
  type GroupContext,
  type SettledCheck,
} from './group-access';
import * as repo from './groups.repository';

export type Clock = () => Date;

const DAY_MS = 24 * 60 * 60 * 1000;

export class InvalidInvitationError extends AppError {
  constructor() {
    super(400, 'INVALID_TOKEN', GROUP_INVITE_INVALID_MESSAGE);
  }
}

const invalidInvitation = () => new InvalidInvitationError();

const isLive = (expiresAt: Date | null, now: Date) => !!expiresAt && expiresAt > now;

async function buildDetail({ tx, group, me }: GroupContext, now: Date): Promise<GroupDetail> {
  const members = await repo.listMembers(tx, group.id);
  const rows = await repo.netBalances(tx, [group.id]);
  const balancesIn = (currency: GroupCurrency): GroupBalance[] =>
    rows
      .filter((row) => row.currency === currency)
      .map((row) => ({ memberId: row.member_id, net: row.net }));
  const balances = { ARS: balancesIn('ARS'), USD: balancesIn('USD') };
  return {
    id: group.id,
    name: group.name,
    isAdmin: isAdmin(me),
    myMemberId: me.id,
    inviteExpiresAt:
      isAdmin(me) && isLive(group.inviteExpiresAt, now)
        ? group.inviteExpiresAt!.toISOString()
        : null,
    members: members.map((member) => ({
      id: member.id,
      name: member.name,
      avatarUrl: member.avatarUrl,
      role: member.role as GroupRole,
      active: !member.leftAt,
    })),
    balances,
    transfers: {
      ARS: simplifyGroupTransfers(balances.ARS),
      USD: simplifyGroupTransfers(balances.USD),
    },
    currenciesWithEntries: GROUP_CURRENCIES.filter((currency) =>
      rows.some((row) => row.currency === currency && row.has_entries),
    ),
  };
}

export function listGroups(userId: string): Promise<GroupSummary[]> {
  return readSnapshot(async (tx) => {
    const mine = await repo.listActiveMemberships(tx, userId);
    const ids = mine.map(({ group }) => group.id);
    const counts = await repo.countActiveMembers(tx, ids);
    const balances = await repo.netBalances(tx, ids, userId);
    const nets = new Map(balances.map((row) => [`${row.group_id}:${row.currency}`, row.net]));
    return mine.map(({ group, member }) => {
      const net = (currency: GroupCurrency) => nets.get(`${group.id}:${currency}`)!;
      return {
        id: group.id,
        name: group.name,
        isAdmin: isAdmin(member),
        memberCount: counts.get(group.id) ?? 0,
        net: { ARS: net('ARS'), USD: net('USD') },
      };
    });
  });
}

export function createGroup(
  userId: string,
  input: CreateGroupInput,
  now: Clock,
): Promise<GroupDetail> {
  return getDb().transaction(async (tx) => {
    const group = await repo.insertGroup(tx, input.name);
    const me = await repo.insertMember(tx, { groupId: group.id, userId, role: 'admin' });
    return buildDetail({ tx, group, me }, now());
  });
}

export function getGroup(userId: string, groupId: string, now: Clock): Promise<GroupDetail> {
  return readGroup(userId, groupId, (ctx) => buildDetail(ctx, now()));
}

/** Mutación reservada al administrador. */
function asAdmin<T>(
  userId: string,
  groupId: string,
  run: (ctx: GroupContext) => Promise<T>,
  settled?: SettledCheck,
): Promise<T> {
  return mutateGroup(
    userId,
    groupId,
    (ctx) => {
      allowOrForbid(isAdmin(ctx.me));
      return run(ctx);
    },
    settled,
  );
}

export function renameGroup(
  userId: string,
  groupId: string,
  input: CreateGroupInput,
  now: Clock,
): Promise<GroupDetail> {
  return asAdmin(
    userId,
    groupId,
    async (ctx) => {
      const group = await repo.updateGroup(ctx.tx, ctx.group.id, { name: input.name });
      return buildDetail({ ...ctx, group }, now());
    },
    SKIP_SETTLED_CHECK,
  );
}

export function deleteGroup(userId: string, groupId: string): Promise<void> {
  return asAdmin(
    userId,
    groupId,
    ({ tx, group }) => repo.deleteGroup(tx, group.id),
    SKIP_SETTLED_CHECK,
  );
}

export function createInvitation(
  userId: string,
  groupId: string,
  now: Clock,
): Promise<GroupInvitation> {
  return asAdmin(
    userId,
    groupId,
    async ({ tx, group }) => {
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(now().getTime() + GROUP_INVITE_TTL_DAYS * DAY_MS);
      await repo.updateGroup(tx, group.id, {
        inviteTokenHash: hashToken(token),
        inviteExpiresAt: expiresAt,
      });
      return { token, expiresAt: expiresAt.toISOString() };
    },
    SKIP_SETTLED_CHECK,
  );
}

export function cancelInvitation(userId: string, groupId: string): Promise<void> {
  return asAdmin(
    userId,
    groupId,
    async ({ tx, group }) => {
      await repo.updateGroup(tx, group.id, { inviteTokenHash: null, inviteExpiresAt: null });
    },
    SKIP_SETTLED_CHECK,
  );
}

async function findInvited(db: Executor, tokenHash: string, now: Date) {
  const group = await repo.findGroupByTokenHash(db, tokenHash);
  if (!group || !isLive(group.inviteExpiresAt, now)) throw invalidInvitation();
  return group;
}

export function previewInvitation(
  userId: string,
  token: string,
  now: Clock,
): Promise<GroupInvitationPreview> {
  return readSnapshot(async (tx) => {
    const group = await findInvited(tx, hashToken(token), now());
    const active = (await repo.listMembers(tx, group.id)).filter((member) => !member.leftAt);
    const membership = await repo.findMembership(tx, group.id, userId);
    return {
      groupId: group.id,
      name: group.name,
      adminName: active.find((member) => member.role === 'admin')!.name,
      memberCount: active.length,
      alreadyMember: !!membership && !membership.leftAt,
    };
  });
}

export async function acceptInvitation(
  userId: string,
  token: string,
  now: Clock,
): Promise<{ groupId: string }> {
  const tokenHash = hashToken(token);
  const { id } = await findInvited(getDb(), tokenHash, now());
  return withLockedGroup(
    userId,
    id,
    invalidInvitation,
    async ({ tx, group, membership }) => {
      // Bajo el candado: el link pudo cancelarse, reemplazarse o vencer mientras se esperaba.
      if (group.inviteTokenHash !== tokenHash || !isLive(group.inviteExpiresAt, now())) {
        throw invalidInvitation();
      }
      if (membership && !membership.leftAt) return { groupId: group.id };
      const active = (await repo.countActiveMembers(tx, [group.id])).get(group.id) ?? 0;
      if (active >= GROUP_MAX_ACTIVE_MEMBERS) {
        throw new ConflictError(`El grupo ya tiene ${GROUP_MAX_ACTIVE_MEMBERS} miembros.`);
      }
      if (membership) await repo.setLeftAt(tx, membership.id, null);
      else await repo.insertMember(tx, { groupId: group.id, userId, role: 'member' });
      return { groupId: group.id };
    },
    SKIP_SETTLED_CHECK,
  );
}

export function leaveGroup(userId: string, groupId: string, now: Clock): Promise<void> {
  return mutateGroup(
    userId,
    groupId,
    async ({ tx, me }) => {
      if (isAdmin(me)) {
        throw new ConflictError('El administrador no puede salir: tiene que eliminar el grupo.');
      }
      await repo.setLeftAt(tx, me.id, now());
    },
    'Para salir, tu saldo tiene que estar en cero en las dos monedas.',
  );
}

export function removeMember(
  userId: string,
  groupId: string,
  memberId: string,
  now: Clock,
): Promise<void> {
  return asAdmin(
    userId,
    groupId,
    async ({ tx, group }) => {
      const member = await repo.findMember(tx, group.id, memberId);
      if (!member) throw new NotFoundError();
      if (isAdmin(member)) {
        throw new ConflictError('El administrador no puede salir: tiene que eliminar el grupo.');
      }
      if (member.leftAt) return;
      await repo.setLeftAt(tx, member.id, now());
    },
    'Solo se puede sacar a alguien con saldo cero en las dos monedas.',
  );
}
