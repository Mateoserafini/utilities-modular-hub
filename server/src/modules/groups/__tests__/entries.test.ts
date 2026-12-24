import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  groupEntriesResponseSchema,
  groupExpenseResponseSchema,
  groupListResponseSchema,
  groupPaymentResponseSchema,
} from '@hub/shared';
import { closeDb } from '../../../config/db';
import { resetDb } from '../../../test/db';
import {
  as,
  clock,
  detail,
  entries,
  expectError,
  expense,
  MISSING,
  nets,
  newGroup,
  payment,
  stateOf,
  type TestGroup,
} from './helpers';

let group: TestGroup<'ana' | 'beto' | 'cora'>;

beforeEach(async () => {
  clock.now = null;
  await resetDb();
  group = await newGroup('ana', 'beto', 'cora');
});
afterAll(closeDb);

const everyone = () => [group.ids.ana, group.ids.beto, group.ids.cora];
const addExpense = async (body: object, user = group.users.ana) => {
  const res = await as(user).post(`/${group.id}/expenses`, body);
  expect(res.status).toBe(201);
  return groupExpenseResponseSchema.parse(res.body).data;
};
const addPayment = async (body: object, user = group.users.ana) => {
  const res = await as(user).post(`/${group.id}/payments`, body);
  expect(res.status).toBe(201);
  return groupPaymentResponseSchema.parse(res.body).data;
};
const view = () => detail(group.users.ana, group.id);
const state = () => stateOf(group.users.ana, group.id);

describe('gastos y saldos', () => {
  it('100.00 entre 3: centavos exactos, el sobrante al menor memberId, saldos que suman cero', async () => {
    const { ids } = group;
    const sorted = [...everyone()].sort();
    const saved = await addExpense(expense(ids.ana, everyone().reverse()));

    expect(saved.shares).toEqual([
      { memberId: sorted[0], amount: '33.34' },
      { memberId: sorted[1], amount: '33.33' },
      { memberId: sorted[2], amount: '33.33' },
    ]);
    expect(saved).toMatchObject({
      kind: 'expense',
      amount: '100.00',
      currency: 'ARS',
      date: '2026-03-10',
      paidByMemberId: ids.ana,
      createdByMemberId: ids.ana,
      canEdit: true,
      canDelete: true,
    });
    const share = (id: string) => saved.shares.find((s) => s.memberId === id)!.amount;
    const data = await view();
    expect(nets(data)).toEqual({
      [ids.ana]: share(ids.ana) === '33.34' ? '66.66' : '66.67',
      [ids.beto]: `-${share(ids.beto)}`,
      [ids.cora]: `-${share(ids.cora)}`,
    });
    expect(data.transfers.ARS).toHaveLength(2);
    expect(data.transfers.ARS).toEqual(
      expect.arrayContaining([
        { fromMemberId: ids.beto, toMemberId: ids.ana, amount: share(ids.beto) },
        { fromMemberId: ids.cora, toMemberId: ids.ana, amount: share(ids.cora) },
      ]),
    );
    expect(data.transfers.USD).toEqual([]);
    expect(await entries(group.users.ana, group.id)).toEqual([saved]);
  });

  it('0.01 entre 3 deja partes en cero', async () => {
    const saved = await addExpense(expense(group.ids.ana, everyone(), { amount: '0.01' }));
    expect(saved.shares.map((s) => s.amount)).toEqual(['0.01', '0.00', '0.00']);
  });

  it('subconjunto de participantes y pagador que no participa', async () => {
    const { ids } = group;
    await addExpense(expense(ids.ana, [ids.beto, ids.cora], { amount: '90' }));
    expect(nets(await view())).toEqual({
      [ids.ana]: '90.00',
      [ids.beto]: '-45.00',
      [ids.cora]: '-45.00',
    });
  });

  it('ARS y USD llevan saldos separados', async () => {
    const { ids } = group;
    await addExpense(expense(ids.ana, [ids.ana, ids.beto], { amount: '50' }));
    await addExpense(expense(ids.beto, [ids.beto, ids.cora], { amount: '20', currency: 'USD' }));
    const data = await view();
    expect(nets(data)).toEqual({
      [ids.ana]: '25.00',
      [ids.beto]: '-25.00',
      [ids.cora]: '0.00',
    });
    expect(nets(data, 'USD')).toEqual({
      [ids.ana]: '0.00',
      [ids.beto]: '10.00',
      [ids.cora]: '-10.00',
    });
    expect(data.transfers.USD).toEqual([
      { fromMemberId: ids.cora, toMemberId: ids.beto, amount: '10.00' },
    ]);
    const mine = groupListResponseSchema.parse((await as(group.users.beto).get()).body).data;
    expect(mine).toEqual([
      {
        id: group.id,
        name: 'Viaje',
        isAdmin: false,
        memberCount: 3,
        net: { ARS: '-25.00', USD: '10.00' },
      },
    ]);
  });

  it('editar pagador, monto y participantes recalcula partes y saldos sin cambiar el autor', async () => {
    const { ids, users } = group;
    const saved = await addExpense(expense(ids.beto, everyone()), users.beto);
    const res = await as(users.ana).patch(
      `/${group.id}/expenses/${saved.id}`,
      expense(ids.cora, [ids.ana, ids.cora], {
        amount: '30,5',
        description: ' Taxi ',
        currency: 'USD',
        date: '2026-03-11',
      }),
    );
    expect(res.status).toBe(200);
    const edited = groupExpenseResponseSchema.parse(res.body).data;
    expect(edited).toMatchObject({
      id: saved.id,
      description: 'Taxi',
      amount: '30.50',
      currency: 'USD',
      date: '2026-03-11',
      paidByMemberId: ids.cora,
      createdByMemberId: ids.beto,
    });
    expect(edited.shares).toEqual(
      [ids.ana, ids.cora].sort().map((memberId) => ({ memberId, amount: '15.25' })),
    );
    const data = await view();
    expect(nets(data)).toEqual({ [ids.ana]: '0.00', [ids.beto]: '0.00', [ids.cora]: '0.00' });
    expect(nets(data, 'USD')).toEqual({
      [ids.ana]: '-15.25',
      [ids.beto]: '0.00',
      [ids.cora]: '15.25',
    });
  });

  it('el admin elimina un gasto y los saldos vuelven a cero', async () => {
    const saved = await addExpense(expense(group.ids.beto, everyone()), group.users.beto);
    expect((await as(group.users.ana).delete(`/${group.id}/expenses/${saved.id}`)).status).toBe(
      204,
    );
    expect(await entries(group.users.ana, group.id)).toEqual([]);
    expect(Object.values(nets(await view()))).toEqual(['0.00', '0.00', '0.00']);
  });

  it('datos inválidos → 400 sin guardar nada', async () => {
    const { ids, users } = group;
    const other = await newGroup('dani');
    const before = await state();
    const valid = expense(ids.ana, everyone());
    const invalid = [
      { ...valid, amount: '0' },
      { ...valid, amount: '1.234' },
      { ...valid, currency: 'EUR' },
      { ...valid, date: '2026-02-30' },
      { ...valid, description: '   ' },
      { ...valid, description: 'x'.repeat(161) },
      { ...valid, participantIds: [] },
      { ...valid, participantIds: [ids.ana, ids.ana] },
      { ...valid, participantIds: [MISSING] },
      { ...valid, participantIds: [other.ids.dani] },
      { ...valid, paidByMemberId: other.ids.dani },
    ];
    for (const body of invalid) {
      expectError(await as(users.ana).post(`/${group.id}/expenses`, body), 400, 'VALIDATION_ERROR');
    }
    const transfer = payment(ids.ana, ids.beto);
    for (const body of [
      { ...transfer, toMemberId: ids.ana },
      { ...transfer, amount: '-1' },
      { ...transfer, toMemberId: other.ids.dani },
    ]) {
      expectError(await as(users.ana).post(`/${group.id}/payments`, body), 400, 'VALIDATION_ERROR');
    }
    expect(await state()).toEqual(before);
  });
});

describe('monedas con movimientos', () => {
  const currencies = async () => (await view()).currenciesWithEntries;

  it('incluye una moneda saldada, también si solo tiene pagos, y ninguna sin movimientos', async () => {
    const { ids } = group;
    expect(await currencies()).toEqual([]);

    const spent = await addExpense(expense(ids.ana, [ids.ana]));
    expect(nets(await view())).toEqual({
      [ids.ana]: '0.00',
      [ids.beto]: '0.00',
      [ids.cora]: '0.00',
    });
    expect(await currencies()).toEqual(['ARS']);

    const paid = await addPayment(payment(ids.beto, ids.ana, { currency: 'USD' }));
    expect(await currencies()).toEqual(['ARS', 'USD']);

    expect((await as(group.users.ana).delete(`/${group.id}/expenses/${spent.id}`)).status).toBe(
      204,
    );
    expect(await currencies()).toEqual(['USD']);
    expect((await as(group.users.ana).delete(`/${group.id}/payments/${paid.id}`)).status).toBe(204);
    expect(await currencies()).toEqual([]);
  });
});

describe('pagos', () => {
  it('saldar mueve los saldos; pagar de más está permitido y da vuelta la deuda', async () => {
    const { ids, users } = group;
    await addExpense(expense(ids.ana, [ids.ana, ids.beto]));
    const paid = await addPayment(payment(ids.beto, ids.ana, { amount: '50' }), users.beto);
    expect(paid).toMatchObject({
      kind: 'payment',
      amount: '50.00',
      fromMemberId: ids.beto,
      toMemberId: ids.ana,
      createdByMemberId: ids.beto,
      canEdit: true,
      canDelete: false,
    });
    expect((await view()).transfers.ARS).toEqual([]);

    const res = await as(users.beto).patch(
      `/${group.id}/payments/${paid.id}`,
      payment(ids.beto, ids.ana, { amount: '80' }),
    );
    expect(res.status).toBe(200);
    expect((await view()).transfers.ARS).toEqual([
      { fromMemberId: ids.ana, toMemberId: ids.beto, amount: '30.00' },
    ]);

    expect((await as(users.ana).delete(`/${group.id}/payments/${paid.id}`)).status).toBe(204);
    expect((await view()).transfers.ARS).toEqual([
      { fromMemberId: ids.beto, toMemberId: ids.ana, amount: '50.00' },
    ]);
  });
});

describe('permisos sobre gastos y pagos', () => {
  it('un miembro edita solo lo suyo y no elimina nada; el admin puede todo', async () => {
    const { ids, users } = group;
    const spent = await addExpense(expense(ids.beto, everyone()), users.beto);
    const paid = await addPayment(payment(ids.beto, ids.cora), users.beto);
    const before = await state();

    for (const [user, canEdit, canDelete] of [
      [users.ana, true, true],
      [users.beto, true, false],
      [users.cora, false, false],
    ] as const) {
      const list = await entries(user, group.id);
      expect(list.map((e) => [e.canEdit, e.canDelete])).toEqual([
        [canEdit, canDelete],
        [canEdit, canDelete],
      ]);
    }

    const spentPath = `/${group.id}/expenses/${spent.id}`;
    const paidPath = `/${group.id}/payments/${paid.id}`;
    // Cora no anotó ninguno (aunque participa en los dos).
    expectError(
      await as(users.cora).patch(spentPath, expense(ids.cora, everyone())),
      403,
      'FORBIDDEN',
    );
    expectError(
      await as(users.cora).patch(paidPath, payment(ids.beto, ids.cora, { amount: '1' })),
      403,
      'FORBIDDEN',
    );
    // Nadie que no sea admin elimina, ni siquiera lo propio.
    for (const user of [users.beto, users.cora]) {
      expectError(await as(user).delete(spentPath), 403, 'FORBIDDEN');
      expectError(await as(user).delete(paidPath), 403, 'FORBIDDEN');
    }
    expect(await state()).toEqual(before);

    expect(
      (await as(users.beto).patch(spentPath, expense(ids.beto, everyone(), { amount: '3' })))
        .status,
    ).toBe(200);
    expect(
      (await as(users.ana).patch(spentPath, expense(ids.beto, everyone(), { amount: '6' }))).status,
    ).toBe(200);
    expect(
      (await as(users.ana).patch(paidPath, payment(ids.beto, ids.cora, { amount: '2' }))).status,
    ).toBe(200);
    expect((await as(users.ana).delete(spentPath)).status).toBe(204);
    expect((await as(users.ana).delete(paidPath)).status).toBe(204);
  });

  it('un miembro solo registra o deja pagos en los que participa; el admin entre cualesquiera', async () => {
    const { ids, users } = group;
    await addPayment(payment(ids.beto, ids.cora), users.ana);
    const mine = await addPayment(payment(ids.beto, ids.ana), users.beto);
    await addPayment(payment(ids.cora, ids.beto), users.beto);
    const before = await state();

    expectError(
      await as(users.beto).post(`/${group.id}/payments`, payment(ids.ana, ids.cora)),
      403,
      'FORBIDDEN',
    );
    expectError(
      await as(users.beto).patch(`/${group.id}/payments/${mine.id}`, payment(ids.ana, ids.cora)),
      403,
      'FORBIDDEN',
    );
    expect(await state()).toEqual(before);
  });

  it('ids de otro grupo o inexistentes en la URL → 404 idéntico, sin cambios', async () => {
    const { ids, users } = group;
    const other = await newGroup('dani', 'ema');
    const created = await as(other.users.dani).post(
      `/${other.id}/expenses`,
      expense(other.ids.dani, [other.ids.ema]),
    );
    const otherExpense = groupExpenseResponseSchema.parse(created.body).data.id;
    const paid = await as(other.users.dani).post(
      `/${other.id}/payments`,
      payment(other.ids.ema, other.ids.dani),
    );
    const otherPayment = groupPaymentResponseSchema.parse(paid.body).data.id;
    const before = await state();
    const otherBefore = await stateOf(other.users.dani, other.id);
    const missing = expectError(await as(users.ana).get(`/${MISSING}`), 404, 'NOT_FOUND');

    for (const user of [users.ana, users.beto]) {
      for (const res of [
        await as(user).patch(`/${group.id}/expenses/${otherExpense}`, expense(ids.ana, [ids.ana])),
        await as(user).delete(`/${group.id}/expenses/${otherExpense}`),
        await as(user).delete(`/${group.id}/expenses/${MISSING}`),
        await as(user).patch(`/${group.id}/payments/${otherPayment}`, payment(ids.ana, ids.beto)),
        await as(user).delete(`/${group.id}/payments/${otherPayment}`),
      ]) {
        expect(expectError(res, 404, 'NOT_FOUND')).toEqual(missing);
      }
    }
    expect(
      expectError(
        await as(users.ana).delete(`/${group.id}/members/${other.ids.ema}`),
        404,
        'NOT_FOUND',
      ),
    ).toEqual(missing);
    expect(await state()).toEqual(before);
    expect(await stateOf(other.users.dani, other.id)).toEqual(otherBefore);
  });
});

describe('lista de movimientos', () => {
  const page = async (query: string) => {
    const res = await as(group.users.ana).get(`/${group.id}/entries${query}`);
    expect(res.status).toBe(200);
    return groupEntriesResponseSchema.parse(res.body);
  };

  it('mezcla gastos y pagos por fecha y alta, paginada con cursor estable', async () => {
    const { ids } = group;
    const e1 = await addExpense(expense(ids.ana, everyone(), { date: '2026-03-01' }));
    const p1 = await addPayment(payment(ids.beto, ids.ana, { date: '2026-03-05' }));
    const e2 = await addExpense(expense(ids.ana, everyone(), { date: '2026-03-05' }));
    const p2 = await addPayment(payment(ids.cora, ids.ana, { date: '2026-03-05' }));
    const e3 = await addExpense(expense(ids.ana, everyone(), { date: '2026-02-01' }));
    const expected = [p2.id, e2.id, p1.id, e1.id, e3.id];

    const all = await page('');
    expect(all.data.map((e) => e.id)).toEqual(expected);
    expect(all.meta.nextCursor).toBeNull();

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const res: Awaited<ReturnType<typeof page>> = await page(
        `?limit=2${cursor ? `&cursor=${cursor}` : ''}`,
      );
      seen.push(...res.data.map((e) => e.id));
      // Un alta más nueva entre páginas no repite ni saltea lo que falta.
      if (seen.length === 2) await addExpense(expense(ids.ana, everyone(), { date: '2026-04-01' }));
      cursor = res.meta.nextCursor;
    } while (cursor);
    expect(seen).toEqual(expected);

    const exact = await page('?limit=6');
    expect(exact.meta.nextCursor).toBeNull();
  });

  it('cursor o limit inválidos → 400', async () => {
    const encode = (value: string) => Buffer.from(value).toString('base64url');
    const stamp = '2026-03-01T10:00:00.000000Z';
    for (const query of [
      '?cursor=nada',
      `?cursor=${encode('a|b|c')}`,
      `?cursor=${encode(`2026-02-31|${stamp}|${MISSING}`)}`,
      `?cursor=${encode(`2026-03-01|2026-13-01T10:00:00.000000Z|${MISSING}`)}`,
      // Postgres no tiene año 0000 (22008).
      `?cursor=${encode(`2026-03-01|0000-01-01T10:00:00.000000Z|${MISSING}`)}`,
      `?cursor=${encode(`2026-03-01|${stamp}|x`)}`,
      `?cursor=${encode(`2026-03-01|${stamp}|${MISSING}|x`)}`,
      '?cursor=a&cursor=b',
      '?limit=0',
      '?limit=101',
    ]) {
      expectError(
        await as(group.users.ana).get(`/${group.id}/entries${query}`),
        400,
        'VALIDATION_ERROR',
      );
    }
  });
});
