import type { GroupCurrency, GroupDetail, GroupMember } from '@hub/shared';
import { ApiRequestError } from '../../core/api/http';
import { formatMoney } from '../../core/utils/money';

export const errorMessage = (err: unknown) =>
  err instanceof ApiRequestError ? err.message : err ? 'No se pudo guardar.' : null;

export const CURRENCY_NAMES: Record<GroupCurrency, string> = { ARS: 'Pesos', USD: 'Dólares' };

/** -1 debo, 0 al día, 1 me deben. Sobre el string decimal, sin pasar por float. */
export function signOf(net: string): -1 | 0 | 1 {
  if (/^-?0+(\.0+)?$/.test(net)) return 0;
  return net.startsWith('-') ? -1 : 1;
}

export const absoluteAmount = (net: string) => net.replace(/^-/, '');

/** Mi saldo en palabras; `null` si está en cero. */
export function myNetText(net: string, currency: GroupCurrency): string | null {
  const sign = signOf(net);
  if (sign === 0) return null;
  return `${sign > 0 ? 'Te deben' : 'Debés'} ${formatMoney(absoluteAmount(net), currency)}`;
}

export const peopleCount = (count: number) => `${count} ${count === 1 ? 'persona' : 'personas'}`;

/** Cómo se nombra a cada miembro: yo soy "vos". */
export function memberNames(group: GroupDetail) {
  const byId = new Map<string, GroupMember>(group.members.map((m) => [m.id, m]));
  return {
    isMe: (id: string) => id === group.myMemberId,
    /** El nombre de la persona, también el mío: para etiquetas de botones. */
    full: (id: string) => byId.get(id)?.name ?? 'Alguien',
    /** En medio de una frase. */
    name: (id: string) => (id === group.myMemberId ? 'vos' : (byId.get(id)?.name ?? 'Alguien')),
    /** Solo o al principio. */
    title: (id: string) => (id === group.myMemberId ? 'Vos' : (byId.get(id)?.name ?? 'Alguien')),
    /** En un campo de formulario: avisa si salió del grupo. */
    option: (id: string) => {
      const member = byId.get(id);
      const name = id === group.myMemberId ? 'Vos' : (member?.name ?? 'Alguien');
      return member?.active === false ? `${name} (salió del grupo)` : name;
    },
  };
}

export type MemberNames = ReturnType<typeof memberNames>;

/** Ids elegibles: miembros activos y, al editar, quienes ya eran parte del movimiento. */
export function selectableIds(group: GroupDetail, involved: readonly string[] = []): string[] {
  return group.members.filter((m) => m.active || involved.includes(m.id)).map((m) => m.id);
}
