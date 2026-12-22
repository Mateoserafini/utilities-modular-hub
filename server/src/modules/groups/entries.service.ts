import { z } from 'zod';
import {
  isoDateSchema,
  splitGroupExpense,
  type groupExpenseInputSchema,
  type groupPaymentInputSchema,
  type GroupCurrency,
  type GroupEntriesQuery,
  type GroupEntriesResponse,
  type GroupExpenseEntry,
  type GroupPaymentEntry,
  type GroupShare,
} from '@hub/shared';
import { NotFoundError, ValidationError } from '../../core/errors/app-error';
import * as repo from './entries.repository';
import {
  allowOrForbid,
  canDeleteEntry,
  canEditEntry,
  isAdmin,
  mutateGroup,
  readGroup,
  type GroupContext,
} from './group-access';
import { listMembers } from './groups.repository';

type ExpenseInput = z.output<typeof groupExpenseInputSchema>;
type PaymentInput = z.output<typeof groupPaymentInputSchema>;

const NOT_A_MEMBER = 'Elegí personas que estén en el grupo.';
const BAD_CURSOR = 'Cursor inválido.';

/**
 * Quienes figuran en un movimiento tienen que ser del grupo y estar activos, o haber sido ya parte
 * de ese mismo movimiento (al editar).
 */
async function assertAllowedMembers(
  { tx, group }: GroupContext,
  memberIds: string[],
  alreadyIn: string[] = [],
): Promise<void> {
  const allowed = new Set(alreadyIn);
  for (const member of await listMembers(tx, group.id)) {
    if (!member.leftAt) allowed.add(member.id);
  }
  if (!memberIds.every((id) => allowed.has(id))) throw new ValidationError([], NOT_A_MEMBER);
}

const permissions = (me: GroupContext['me'], entry: { createdByMemberId: string }) => ({
  createdByMemberId: entry.createdByMemberId,
  canEdit: canEditEntry(me, entry),
  canDelete: canDeleteEntry(me),
});

type EntryFields = 'id' | 'amount' | 'currency' | 'occurredAt' | 'createdByMemberId';

function toExpense(
  me: GroupContext['me'],
  row: Pick<repo.ExpenseRow, EntryFields | 'description' | 'paidByMemberId'>,
  shares: GroupShare[],
): GroupExpenseEntry {
  return {
    kind: 'expense',
    id: row.id,
    description: row.description,
    amount: row.amount,
    currency: row.currency as GroupCurrency,
    date: row.occurredAt,
    paidByMemberId: row.paidByMemberId,
    shares,
    ...permissions(me, row),
  };
}

function toPayment(
  me: GroupContext['me'],
  row: Pick<repo.PaymentRow, EntryFields | 'fromMemberId' | 'toMemberId'>,
): GroupPaymentEntry {
  return {
    kind: 'payment',
    id: row.id,
    amount: row.amount,
    currency: row.currency as GroupCurrency,
    date: row.occurredAt,
    fromMemberId: row.fromMemberId,
    toMemberId: row.toMemberId,
    ...permissions(me, row),
  };
}

const expenseValues = (input: ExpenseInput): repo.ExpenseValues => ({
  description: input.description,
  amount: input.amount,
  currency: input.currency,
  occurredAt: input.date,
  paidByMemberId: input.paidByMemberId,
});

const paymentValues = (input: PaymentInput): repo.PaymentValues => ({
  amount: input.amount,
  currency: input.currency,
  occurredAt: input.date,
  fromMemberId: input.fromMemberId,
  toMemberId: input.toMemberId,
});

async function saveShares(
  { tx, group }: GroupContext,
  row: repo.ExpenseRow,
  participantIds: string[],
): Promise<GroupShare[]> {
  const shares = splitGroupExpense(row.amount, participantIds);
  await repo.replaceShares(tx, group.id, row.id, shares);
  return shares;
}

export function createExpense(
  userId: string,
  groupId: string,
  input: ExpenseInput,
): Promise<GroupExpenseEntry> {
  return mutateGroup(userId, groupId, async (ctx) => {
    await assertAllowedMembers(ctx, [input.paidByMemberId, ...input.participantIds]);
    const row = await repo.insertExpense(ctx.tx, {
      ...expenseValues(input),
      groupId: ctx.group.id,
      createdByMemberId: ctx.me.id,
    });
    return toExpense(ctx.me, row, await saveShares(ctx, row, input.participantIds));
  });
}

async function findExpenseOrThrow({ tx, group }: GroupContext, id: string) {
  const row = await repo.findExpense(tx, group.id, id);
  if (!row) throw new NotFoundError();
  return row;
}

export function updateExpense(
  userId: string,
  groupId: string,
  id: string,
  input: ExpenseInput,
): Promise<GroupExpenseEntry> {
  return mutateGroup(userId, groupId, async (ctx) => {
    const current = await findExpenseOrThrow(ctx, id);
    allowOrForbid(canEditEntry(ctx.me, current));
    const shares = (await repo.sharesByExpense(ctx.tx, [current.id])).get(current.id)!;
    await assertAllowedMembers(
      ctx,
      [input.paidByMemberId, ...input.participantIds],
      [current.paidByMemberId, ...shares.map((share) => share.memberId)],
    );
    const row = await repo.updateExpense(ctx.tx, ctx.group.id, current.id, expenseValues(input));
    return toExpense(ctx.me, row, await saveShares(ctx, row, input.participantIds));
  });
}

export function deleteExpense(userId: string, groupId: string, id: string): Promise<void> {
  return mutateGroup(userId, groupId, async (ctx) => {
    const current = await findExpenseOrThrow(ctx, id);
    allowOrForbid(canDeleteEntry(ctx.me));
    await repo.deleteExpense(ctx.tx, ctx.group.id, current.id);
  });
}

/** Quien no es admin solo registra (o deja) pagos en los que es quien paga o quien recibe. */
function assertTakesPart(me: GroupContext['me'], input: PaymentInput): void {
  allowOrForbid(isAdmin(me) || input.fromMemberId === me.id || input.toMemberId === me.id);
}

export function createPayment(
  userId: string,
  groupId: string,
  input: PaymentInput,
): Promise<GroupPaymentEntry> {
  return mutateGroup(userId, groupId, async (ctx) => {
    assertTakesPart(ctx.me, input);
    await assertAllowedMembers(ctx, [input.fromMemberId, input.toMemberId]);
    const row = await repo.insertPayment(ctx.tx, {
      ...paymentValues(input),
      groupId: ctx.group.id,
      createdByMemberId: ctx.me.id,
    });
    return toPayment(ctx.me, row);
  });
}

async function findPaymentOrThrow({ tx, group }: GroupContext, id: string) {
  const row = await repo.findPayment(tx, group.id, id);
  if (!row) throw new NotFoundError();
  return row;
}

export function updatePayment(
  userId: string,
  groupId: string,
  id: string,
  input: PaymentInput,
): Promise<GroupPaymentEntry> {
  return mutateGroup(userId, groupId, async (ctx) => {
    const current = await findPaymentOrThrow(ctx, id);
    allowOrForbid(canEditEntry(ctx.me, current));
    assertTakesPart(ctx.me, input);
    await assertAllowedMembers(
      ctx,
      [input.fromMemberId, input.toMemberId],
      [current.fromMemberId, current.toMemberId],
    );
    const row = await repo.updatePayment(ctx.tx, ctx.group.id, current.id, paymentValues(input));
    return toPayment(ctx.me, row);
  });
}

export function deletePayment(userId: string, groupId: string, id: string): Promise<void> {
  return mutateGroup(userId, groupId, async (ctx) => {
    const current = await findPaymentOrThrow(ctx, id);
    allowOrForbid(canDeleteEntry(ctx.me));
    await repo.deletePayment(ctx.tx, ctx.group.id, current.id);
  });
}

// --- Lista paginada ---

const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

/** `timestamptz` con microsegundos y que exista (Date solo llega a milisegundos). */
const isTimestamp = (value: string) => {
  // Postgres no tiene año 0000: llegaría a la consulta y sería un 500.
  if (!TIMESTAMP.test(value) || value.startsWith('0000')) return false;
  const millis = `${value.slice(0, 23)}Z`;
  const parsed = new Date(millis);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString() === millis;
};

const cursorSchema = z.tuple([isoDateSchema, z.string().refine(isTimestamp), z.uuid()]);

const encodeCursor = (row: repo.EntryRow) =>
  Buffer.from(`${row.date}|${row.created_at}|${row.id}`).toString('base64url');

function decodeCursor(cursor: string): repo.EntryPosition {
  const parsed = cursorSchema.safeParse(Buffer.from(cursor, 'base64url').toString().split('|'));
  if (!parsed.success) throw new ValidationError([], BAD_CURSOR);
  const [date, createdAt, id] = parsed.data;
  return { date, createdAt, id };
}

export function listEntries(
  userId: string,
  groupId: string,
  { cursor, limit }: GroupEntriesQuery,
): Promise<GroupEntriesResponse> {
  const after = cursor ? decodeCursor(cursor) : undefined;
  return readGroup(userId, groupId, async ({ tx, group, me }) => {
    const rows = await repo.listEntries(tx, group.id, limit + 1, after);
    const page = rows.slice(0, limit);
    const shares = await repo.sharesByExpense(
      tx,
      page.filter((row) => row.kind === 'expense').map((row) => row.id),
    );
    return {
      data: page.map((row) => {
        const fields = {
          id: row.id,
          amount: row.amount,
          currency: row.currency,
          occurredAt: row.date,
          createdByMemberId: row.created_by_member_id,
        };
        return row.kind === 'expense'
          ? toExpense(
              me,
              { ...fields, description: row.description!, paidByMemberId: row.paid_by_member_id! },
              shares.get(row.id)!,
            )
          : toPayment(me, {
              ...fields,
              fromMemberId: row.from_member_id!,
              toMemberId: row.to_member_id!,
            });
      }),
      meta: { nextCursor: rows.length > limit ? encodeCursor(page[page.length - 1]!) : null },
    };
  });
}
