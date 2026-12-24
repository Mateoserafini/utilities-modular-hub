import { describe, expect, it } from 'vitest';
import {
  GROUP_INVITE_INVALID_MESSAGE,
  computeGroupBalances,
  createGroupInputSchema,
  groupDetailResponseSchema,
  groupEntriesQuerySchema,
  groupEntriesResponseSchema,
  groupExpenseInputSchema,
  groupInvitationTokenInputSchema,
  groupListResponseSchema,
  groupPaymentInputSchema,
  simplifyGroupTransfers,
  splitGroupExpense,
  updateGroupInputSchema,
  type GroupBalance,
} from '../index';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const C = '00000000-0000-4000-8000-00000000000c';
const D = '00000000-0000-4000-8000-00000000000d';

const messages = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.success ? [] : r.error!.issues.map((i) => i.message);

const cents = (value: string) => BigInt(value.replace('.', ''));

/** Aplica los pagos sobre los saldos: si saldan todo, quedan todos en 0. */
function settle(balances: GroupBalance[]): bigint[] {
  const net = new Map(balances.map((b) => [b.memberId, cents(b.net)]));
  for (const t of simplifyGroupTransfers(balances)) {
    expect(cents(t.amount) > 0n).toBe(true);
    net.set(t.fromMemberId, net.get(t.fromMemberId)! + cents(t.amount));
    net.set(t.toMemberId, net.get(t.toMemberId)! - cents(t.amount));
  }
  return [...net.values()];
}

describe('nombre del grupo', () => {
  it.each([createGroupInputSchema, updateGroupInputSchema])('recorta y exige 1 a 60', (schema) => {
    expect(schema.parse({ name: '  Viaje  ', otra: 1 })).toEqual({ name: 'Viaje' });
    expect(schema.parse({ name: 'x'.repeat(60) }).name).toHaveLength(60);
    expect(messages(schema.safeParse({ name: '   ' }))).toEqual(['El nombre es obligatorio.']);
    expect(messages(schema.safeParse({ name: 'x'.repeat(61) }))).toEqual(['Máximo 60 caracteres.']);
  });
});

describe('groupExpenseInputSchema', () => {
  const valid = {
    description: ' Cena ',
    amount: '10,5',
    currency: 'ARS',
    date: '2026-12-22',
    paidByMemberId: A,
    participantIds: [A, B],
  };
  const parse = (change: Record<string, unknown>) =>
    groupExpenseInputSchema.safeParse({ ...valid, ...change });

  it('normaliza el monto y recorta la descripción', () => {
    expect(groupExpenseInputSchema.parse(valid)).toEqual({
      ...valid,
      description: 'Cena',
      amount: '10.50',
    });
    expect(parse({ currency: 'USD' }).success).toBe(true);
  });

  it.each(['0', '-1', '1,234', 'abc', '1000000000000'])('rechaza el monto %s', (amount) => {
    expect(parse({ amount }).success).toBe(false);
  });

  it('solo admite ARS y USD', () => {
    expect(messages(parse({ currency: 'EUR' }))).toEqual(['Moneda no soportada.']);
  });

  it('exige descripción de 1 a 160 y una fecha real', () => {
    expect(messages(parse({ description: '  ' }))).toEqual(['La descripción es obligatoria.']);
    expect(messages(parse({ description: 'x'.repeat(161) }))).toEqual(['Máximo 160 caracteres.']);
    expect(messages(parse({ date: '2026-02-30' }))).toEqual(['Fecha inválida.']);
  });

  it('exige entre 1 y 50 participantes sin repetir', () => {
    const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const ids = (n: number) => Array.from({ length: n }, (_, i) => id(i));
    expect(messages(parse({ participantIds: [] }))).toEqual(['Elegí al menos una persona.']);
    expect(messages(parse({ participantIds: [A, A] }))).toEqual(['Hay personas repetidas.']);
    expect(parse({ participantIds: ids(50) }).success).toBe(true);
    expect(parse({ participantIds: ids(51) }).success).toBe(false);
    expect(parse({ participantIds: ['x'] }).success).toBe(false);
    expect(parse({ paidByMemberId: 'x' }).success).toBe(false);
  });
});

describe('groupPaymentInputSchema', () => {
  const valid = {
    amount: '100',
    currency: 'USD',
    date: '2026-12-22',
    fromMemberId: A,
    toMemberId: B,
  };

  it('normaliza el monto', () => {
    expect(groupPaymentInputSchema.parse(valid)).toEqual({ ...valid, amount: '100.00' });
  });

  it('no deja pagarse a uno mismo ni usar EUR o un monto 0', () => {
    expect(messages(groupPaymentInputSchema.safeParse({ ...valid, toMemberId: A }))).toEqual([
      'Elegí dos personas distintas.',
    ]);
    expect(groupPaymentInputSchema.safeParse({ ...valid, currency: 'EUR' }).success).toBe(false);
    expect(groupPaymentInputSchema.safeParse({ ...valid, amount: '0' }).success).toBe(false);
  });
});

describe('invitación y paginado', () => {
  it('un token vacío o enorme da el mismo mensaje de invitación inválida', () => {
    expect(groupInvitationTokenInputSchema.parse({ token: 'abc' })).toEqual({ token: 'abc' });
    for (const token of ['', 'x'.repeat(201), undefined]) {
      expect(messages(groupInvitationTokenInputSchema.safeParse({ token }))).toEqual([
        GROUP_INVITE_INVALID_MESSAGE,
      ]);
    }
  });

  it('limit va de 1 a 100 y por defecto es 20', () => {
    expect(groupEntriesQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(groupEntriesQuerySchema.parse({ limit: '100', cursor: 'abc' })).toEqual({
      limit: 100,
      cursor: 'abc',
    });
    for (const query of [{ limit: '0' }, { limit: '101' }, { limit: '1.5' }, { cursor: '' }]) {
      expect(groupEntriesQuerySchema.safeParse(query).success).toBe(false);
    }
  });
});

describe('respuestas', () => {
  it('lista y detalle tienen los saldos de las dos monedas', () => {
    const summary = {
      id: A,
      name: 'Viaje',
      isAdmin: true,
      memberCount: 2,
      net: { ARS: '10.00', USD: '0.00' },
    };
    expect(groupListResponseSchema.parse({ data: [summary] }).data).toEqual([summary]);

    const detail = {
      id: A,
      name: 'Viaje',
      isAdmin: false,
      myMemberId: B,
      inviteExpiresAt: null,
      members: [{ id: B, name: 'Ana', avatarUrl: null, role: 'member', active: true }],
      balances: { ARS: [{ memberId: B, net: '0.00' }], USD: [] },
      transfers: { ARS: [], USD: [] },
    };
    const parsed = groupDetailResponseSchema.parse({
      data: { ...detail, members: [{ ...detail.members[0], email: 'ana@x.com' }] },
    });
    expect(parsed.data).toEqual(detail);
  });

  it('las monedas con movimientos son opcionales y una clave desconocida no rompe el detalle', () => {
    const detail = {
      id: A,
      name: 'Viaje',
      isAdmin: false,
      myMemberId: B,
      inviteExpiresAt: null,
      members: [],
      balances: { ARS: [], USD: [] },
      transfers: { ARS: [], USD: [] },
    };
    // Server anterior: no manda el campo.
    expect(groupDetailResponseSchema.parse({ data: detail }).data).toEqual(detail);
    const withField = { ...detail, currenciesWithEntries: ['ARS'] };
    expect(groupDetailResponseSchema.parse({ data: withField }).data).toEqual(withField);
    // Client anterior: el esquema no es estricto y descarta lo que no conoce.
    expect(
      groupDetailResponseSchema.parse({ data: { ...detail, campoNuevo: ['ARS'] } }).data,
    ).toEqual(detail);
  });

  it('la lista de movimientos mezcla gastos y pagos', () => {
    const base = {
      id: A,
      amount: '10.00',
      currency: 'ARS',
      date: '2026-12-22',
      createdByMemberId: A,
      canEdit: true,
      canDelete: false,
    };
    const body = {
      data: [
        {
          ...base,
          kind: 'expense',
          description: 'Cena',
          paidByMemberId: A,
          shares: [{ memberId: B, amount: '10.00' }],
        },
        { ...base, kind: 'payment', fromMemberId: B, toMemberId: A },
      ],
      meta: { nextCursor: null },
    };
    expect(groupEntriesResponseSchema.parse(body)).toEqual(body);
  });
});

describe('splitGroupExpense', () => {
  it('reparte los centavos sobrantes por id, sin depender del orden recibido', () => {
    const expected = [
      { memberId: A, amount: '33.34' },
      { memberId: B, amount: '33.33' },
      { memberId: C, amount: '33.33' },
    ];
    expect(splitGroupExpense('100.00', [A, B, C])).toEqual(expected);
    expect(splitGroupExpense('100.00', [C, A, B])).toEqual(expected);
    expect(splitGroupExpense('100.02', [C, B, A]).map((s) => s.amount)).toEqual([
      '33.34',
      '33.34',
      '33.34',
    ]);
  });

  it('suma exactamente el total, también con 1 centavo o el monto máximo', () => {
    expect(splitGroupExpense('0.01', [B, A]).map((s) => s.amount)).toEqual(['0.01', '0.00']);
    expect(splitGroupExpense('5.00', [A])).toEqual([{ memberId: A, amount: '5.00' }]);
    const shares = splitGroupExpense('999999999999.99', [A, B, C, D]);
    expect(shares.reduce((sum, s) => sum + cents(s.amount), 0n)).toBe(99999999999999n);
  });
});

describe('computeGroupBalances', () => {
  const expense = (currency: 'ARS' | 'USD', paidByMemberId: string, amount: string) => ({
    currency,
    paidByMemberId,
    amount,
    shares: splitGroupExpense(amount, [A, B, C]),
  });

  it('separa monedas, aplica los pagos y lista a todos los miembros ordenados por id', () => {
    const balances = computeGroupBalances(
      [D, C, B, A],
      [expense('ARS', A, '100.00'), expense('ARS', B, '30.00'), expense('USD', C, '9.00')],
      [{ currency: 'ARS', fromMemberId: C, toMemberId: A, amount: '20.00' }],
    );
    expect(balances).toEqual({
      ARS: [
        { memberId: A, net: '36.66' }, // 100 − 33,34 − 10 − 20
        { memberId: B, net: '-13.33' }, // 30 − 33,33 − 10
        { memberId: C, net: '-23.33' }, // −33,33 − 10 + 20
        { memberId: D, net: '0.00' },
      ],
      USD: [
        { memberId: A, net: '-3.00' },
        { memberId: B, net: '-3.00' },
        { memberId: C, net: '6.00' },
        { memberId: D, net: '0.00' },
      ],
    });
    for (const list of [balances.ARS, balances.USD]) {
      expect(list.reduce((sum, b) => sum + cents(b.net), 0n)).toBe(0n);
    }
  });

  it('sin movimientos todos quedan en 0 y un pago sin gasto deja crédito a quien paga', () => {
    expect(computeGroupBalances([A, B], [], [])).toEqual({
      ARS: [
        { memberId: A, net: '0.00' },
        { memberId: B, net: '0.00' },
      ],
      USD: [
        { memberId: A, net: '0.00' },
        { memberId: B, net: '0.00' },
      ],
    });
    const paid = computeGroupBalances(
      [A, B],
      [],
      [{ currency: 'USD', fromMemberId: A, toMemberId: B, amount: '0.50' }],
    );
    expect(paid.USD).toEqual([
      { memberId: A, net: '0.50' },
      { memberId: B, net: '-0.50' },
    ]);
  });
});

describe('simplifyGroupTransfers', () => {
  it('el mayor deudor paga al mayor acreedor y salda todo, en cualquier orden de entrada', () => {
    const balances: GroupBalance[] = [
      { memberId: A, net: '64.00' },
      { memberId: B, net: '24' },
      { memberId: C, net: '-52.5' },
      { memberId: D, net: '-35.50' },
    ];
    const expected = [
      { fromMemberId: C, toMemberId: A, amount: '52.50' },
      { fromMemberId: D, toMemberId: B, amount: '24.00' },
      { fromMemberId: D, toMemberId: A, amount: '11.50' },
    ];
    expect(simplifyGroupTransfers(balances)).toEqual(expected);
    expect(simplifyGroupTransfers([...balances].reverse())).toEqual(expected);
  });

  it('salda exactamente cada saldo con a lo sumo n − 1 pagos', () => {
    const ids = Array.from({ length: 9 }, (_, i) => `m${i}`);
    const balances = computeGroupBalances(
      ids,
      ids.map((id, i) => ({
        currency: 'ARS' as const,
        paidByMemberId: id,
        amount: `${i * i * 37 + 1}.0${i}`,
        shares: splitGroupExpense(`${i * i * 37 + 1}.0${i}`, ids.slice(0, i + 1)),
      })),
      [],
    ).ARS;
    expect(settle(balances).every((net) => net === 0n)).toBe(true);
    expect(simplifyGroupTransfers(balances).length).toBeLessThanOrEqual(8);
  });

  it('con empates elige el id menor', () => {
    expect(
      simplifyGroupTransfers([
        { memberId: D, net: '-0.50' },
        { memberId: B, net: '0.50' },
        { memberId: C, net: '-0.50' },
        { memberId: A, net: '0.50' },
      ]),
    ).toEqual([
      { fromMemberId: C, toMemberId: A, amount: '0.50' },
      { fromMemberId: D, toMemberId: B, amount: '0.50' },
    ]);
  });

  it('sin deudas no hay pagos', () => {
    expect(simplifyGroupTransfers([])).toEqual([]);
    expect(simplifyGroupTransfers([{ memberId: A, net: '0' }])).toEqual([]);
  });

  it('rechaza saldos que no suman cero', () => {
    expect(() => simplifyGroupTransfers([{ memberId: A, net: '1.00' }])).toThrow(
      'Los saldos no suman cero.',
    );
  });
});
