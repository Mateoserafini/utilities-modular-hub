import { z } from 'zod';
import { isoDateSchema } from './dates';
import { formatCents, greedySettlement, toCents } from './splits';
import { amountSchema } from './transactions';
import type { Currency } from './users';

// Grupos (CU-22): esquemas de la API y cálculo exacto en centavos (BigInt), sin float.

export const GROUP_NAME_MAX = 60;
export const GROUP_DESCRIPTION_MAX = 160;
export const GROUP_MAX_ACTIVE_MEMBERS = 50;
export const GROUP_INVITE_TTL_DAYS = 7;
export const GROUP_INVITE_INVALID_MESSAGE =
  'La invitación no es válida o venció. Pedí un link nuevo.';

/** Saldos separados por moneda, nunca convertidos. */
export const GROUP_CURRENCIES = ['ARS', 'USD'] as const satisfies readonly Currency[];
export type GroupCurrency = (typeof GROUP_CURRENCIES)[number];

export const GROUP_ROLES = ['admin', 'member'] as const;
export type GroupRole = (typeof GROUP_ROLES)[number];

const currencySchema = z.enum(GROUP_CURRENCIES, { message: 'Moneda no soportada.' });

// --- Pedidos ---

const nameSchema = z
  .string()
  .trim()
  .min(1, 'El nombre es obligatorio.')
  .max(GROUP_NAME_MAX, `Máximo ${GROUP_NAME_MAX} caracteres.`);

export const createGroupInputSchema = z.object({ name: nameSchema });
export type CreateGroupInput = z.input<typeof createGroupInputSchema>;

export const updateGroupInputSchema = z.object({ name: nameSchema });
export type UpdateGroupInput = z.input<typeof updateGroupInputSchema>;

/** Body de `preview` y `accept`: cualquier token mal formado da el mismo mensaje que uno vencido. */
export const groupInvitationTokenInputSchema = z.object({
  token: z
    .string({ message: GROUP_INVITE_INVALID_MESSAGE })
    .min(1, GROUP_INVITE_INVALID_MESSAGE)
    .max(200, GROUP_INVITE_INVALID_MESSAGE),
});
export type GroupInvitationTokenInput = z.input<typeof groupInvitationTokenInputSchema>;

/** Alta y edición de un gasto: el PATCH manda el body completo. */
export const groupExpenseInputSchema = z.object({
  description: z
    .string()
    .trim()
    .min(1, 'La descripción es obligatoria.')
    .max(GROUP_DESCRIPTION_MAX, `Máximo ${GROUP_DESCRIPTION_MAX} caracteres.`),
  amount: amountSchema,
  currency: currencySchema,
  date: isoDateSchema,
  paidByMemberId: z.uuid({ message: 'Elegí quién pagó.' }),
  participantIds: z
    .array(z.uuid())
    .min(1, 'Elegí al menos una persona.')
    .max(GROUP_MAX_ACTIVE_MEMBERS)
    .refine((ids) => new Set(ids).size === ids.length, 'Hay personas repetidas.'),
});
export type GroupExpenseInput = z.input<typeof groupExpenseInputSchema>;

/** Alta y edición de un pago entre dos miembros: el PATCH manda el body completo. */
export const groupPaymentInputSchema = z
  .object({
    amount: amountSchema,
    currency: currencySchema,
    date: isoDateSchema,
    fromMemberId: z.uuid({ message: 'Elegí quién pagó.' }),
    toMemberId: z.uuid({ message: 'Elegí quién recibió.' }),
  })
  .refine((value) => value.fromMemberId !== value.toMemberId, {
    path: ['toMemberId'],
    message: 'Elegí dos personas distintas.',
  });
export type GroupPaymentInput = z.input<typeof groupPaymentInputSchema>;

export const groupEntriesQuerySchema = z.object({
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type GroupEntriesQuery = z.infer<typeof groupEntriesQuerySchema>;

// --- Respuestas ---

/** Saldo neto de un miembro: positivo = le deben, negativo = debe. */
export const groupBalanceSchema = z.object({ memberId: z.uuid(), net: z.string() });
export type GroupBalance = z.infer<typeof groupBalanceSchema>;

export const groupTransferSchema = z.object({
  fromMemberId: z.uuid(),
  toMemberId: z.uuid(),
  amount: z.string(),
});
export type GroupTransfer = z.infer<typeof groupTransferSchema>;

const byCurrency = <T extends z.ZodType>(schema: T) => z.object({ ARS: schema, USD: schema });

export const groupBalancesSchema = byCurrency(z.array(groupBalanceSchema));
export type GroupBalances = z.infer<typeof groupBalancesSchema>;

export const groupTransfersSchema = byCurrency(z.array(groupTransferSchema));
export type GroupTransfers = z.infer<typeof groupTransfersSchema>;

export const groupSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  isAdmin: z.boolean(),
  /** Miembros activos. */
  memberCount: z.number().int(),
  /** Mi saldo neto en cada moneda. */
  net: byCurrency(z.string()),
});
export type GroupSummary = z.infer<typeof groupSummarySchema>;

/** Nombre y foto, nunca el email. `active: false` = salió del grupo. */
export const groupMemberSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  avatarUrl: z.string().nullable(),
  role: z.enum(GROUP_ROLES),
  active: z.boolean(),
});
export type GroupMember = z.infer<typeof groupMemberSchema>;

export const groupDetailSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  isAdmin: z.boolean(),
  myMemberId: z.uuid(),
  /** Solo para el admin y con un link vigente; si no, `null`. */
  inviteExpiresAt: z.string().nullable(),
  members: z.array(groupMemberSchema),
  balances: groupBalancesSchema,
  transfers: groupTransfersSchema,
  /**
   * Monedas con algún gasto o pago, aunque sus saldos estén en cero.
   * Opcional por el client nuevo contra un server anterior (despliegue); el server siempre lo envía.
   */
  currenciesWithEntries: z.array(z.enum(GROUP_CURRENCIES)).optional(),
});
export type GroupDetail = z.infer<typeof groupDetailSchema>;

export const groupInvitationSchema = z.object({ token: z.string(), expiresAt: z.string() });
export type GroupInvitation = z.infer<typeof groupInvitationSchema>;

export const groupInvitationPreviewSchema = z.object({
  groupId: z.uuid(),
  name: z.string(),
  adminName: z.string(),
  memberCount: z.number().int(),
  alreadyMember: z.boolean(),
});
export type GroupInvitationPreview = z.infer<typeof groupInvitationPreviewSchema>;

export const groupInvitationAcceptSchema = z.object({ groupId: z.uuid() });
export type GroupInvitationAccept = z.infer<typeof groupInvitationAcceptSchema>;

export const groupShareSchema = z.object({ memberId: z.uuid(), amount: z.string() });
export type GroupShare = z.infer<typeof groupShareSchema>;

const entryFields = {
  id: z.uuid(),
  amount: z.string(),
  currency: z.enum(GROUP_CURRENCIES),
  date: z.string(),
  createdByMemberId: z.uuid(),
  canEdit: z.boolean(),
  canDelete: z.boolean(),
};

export const groupExpenseEntrySchema = z.object({
  kind: z.literal('expense'),
  ...entryFields,
  description: z.string(),
  paidByMemberId: z.uuid(),
  /** Parte guardada de cada participante. */
  shares: z.array(groupShareSchema),
});
export type GroupExpenseEntry = z.infer<typeof groupExpenseEntrySchema>;

export const groupPaymentEntrySchema = z.object({
  kind: z.literal('payment'),
  ...entryFields,
  fromMemberId: z.uuid(),
  toMemberId: z.uuid(),
});
export type GroupPaymentEntry = z.infer<typeof groupPaymentEntrySchema>;

export const groupEntrySchema = z.discriminatedUnion('kind', [
  groupExpenseEntrySchema,
  groupPaymentEntrySchema,
]);
export type GroupEntry = z.infer<typeof groupEntrySchema>;

export const groupListResponseSchema = z.object({ data: z.array(groupSummarySchema) });
/** `GET /:id`, `POST /` y `PATCH /:id`. */
export const groupDetailResponseSchema = z.object({ data: groupDetailSchema });
export const groupInvitationResponseSchema = z.object({ data: groupInvitationSchema });
export const groupInvitationPreviewResponseSchema = z.object({
  data: groupInvitationPreviewSchema,
});
export const groupInvitationAcceptResponseSchema = z.object({ data: groupInvitationAcceptSchema });
export const groupExpenseResponseSchema = z.object({ data: groupExpenseEntrySchema });
export const groupPaymentResponseSchema = z.object({ data: groupPaymentEntrySchema });
export const groupEntriesResponseSchema = z.object({
  data: z.array(groupEntrySchema),
  meta: z.object({ nextCursor: z.string().nullable() }),
});
export type GroupEntriesResponse = z.infer<typeof groupEntriesResponseSchema>;

// --- Cálculo ---

const parseCents = (value: string): bigint => {
  const [integer = '0', decimals = ''] = value.split('.');
  return toCents(integer, decimals);
};

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Parte iguales en centavos exactos. Los centavos sobrantes van de a uno en orden ascendente de
 * id (no en el orden recibido), y el resultado sale en ese orden.
 */
export function splitGroupExpense(amount: string, participantIds: readonly string[]): GroupShare[] {
  const total = parseCents(amount);
  const n = BigInt(participantIds.length);
  const base = total / n;
  const remainder = Number(total % n);
  return [...participantIds]
    .sort(byId)
    .map((memberId, i) => ({ memberId, amount: formatCents(base + (i < remainder ? 1n : 0n)) }));
}

export interface GroupExpenseRecord {
  currency: GroupCurrency;
  paidByMemberId: string;
  amount: string;
  shares: readonly GroupShare[];
}

export interface GroupPaymentRecord {
  currency: GroupCurrency;
  fromMemberId: string;
  toMemberId: string;
  amount: string;
}

/**
 * Saldo neto de cada miembro por moneda: lo que pagó − su parte + pagos hechos − pagos recibidos.
 * Incluye a todos los `memberIds` (aunque queden en 0) y sale ordenado por id.
 */
export function computeGroupBalances(
  memberIds: readonly string[],
  expenses: readonly GroupExpenseRecord[],
  payments: readonly GroupPaymentRecord[],
): GroupBalances {
  const balancesIn = (currency: GroupCurrency): GroupBalance[] => {
    const nets = new Map(memberIds.map((id) => [id, 0n]));
    const add = (id: string, cents: bigint) => nets.set(id, (nets.get(id) ?? 0n) + cents);
    for (const expense of expenses) {
      if (expense.currency !== currency) continue;
      add(expense.paidByMemberId, parseCents(expense.amount));
      for (const share of expense.shares) add(share.memberId, -parseCents(share.amount));
    }
    for (const payment of payments) {
      if (payment.currency !== currency) continue;
      add(payment.fromMemberId, parseCents(payment.amount));
      add(payment.toMemberId, -parseCents(payment.amount));
    }
    return [...nets.keys()]
      .sort(byId)
      .map((memberId) => ({ memberId, net: formatCents(nets.get(memberId)!) }));
  };
  return { ARS: balancesIn('ARS'), USD: balancesIn('USD') };
}

/**
 * Quién le paga a quién, a partir de los saldos netos de **una** moneda (calculados acá o sumados
 * en SQL: acepta "0", "-12.5"). El mayor deudor paga al mayor acreedor (empate: el menor id), así
 * el resultado no depende del orden de entrada. Los saldos tienen que sumar cero.
 */
export function simplifyGroupTransfers(balances: readonly GroupBalance[]): GroupTransfer[] {
  const sorted = [...balances].sort((a, b) => byId(a.memberId, b.memberId));
  const nets = sorted.map((b) => parseCents(b.net));
  if (nets.reduce((sum, v) => sum + v, 0n) !== 0n) throw new Error('Los saldos no suman cero.');
  return greedySettlement(nets).map((t) => ({
    fromMemberId: sorted[t.from]!.memberId,
    toMemberId: sorted[t.to]!.memberId,
    amount: formatCents(t.amount),
  }));
}
