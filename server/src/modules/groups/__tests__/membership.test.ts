import request from 'supertest';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  authResponseSchema,
  GROUP_INVITE_INVALID_MESSAGE,
  groupDetailResponseSchema,
  groupExpenseResponseSchema,
  groupInvitationAcceptResponseSchema,
  groupInvitationPreviewResponseSchema,
  groupInvitationResponseSchema,
  groupPaymentResponseSchema,
} from '@hub/shared';
import { closeDb, getDb } from '../../../config/db';
import { expenseGroups, users as usersTable } from '../../../db/schema';
import { register } from '../../../test/auth-helpers';
import { resetDb } from '../../../test/db';
import { hashToken } from '../../auth/tokens';
import {
  app,
  as,
  BASE,
  clock,
  detail,
  entries,
  expectError,
  expense,
  invite,
  join,
  MISSING,
  nets,
  newGroup,
  payment,
  signUp,
  stateOf,
  type TestUser,
} from './helpers';

beforeEach(async () => {
  clock.now = null;
  await resetDb();
});
afterEach(() => vi.restoreAllMocks());
afterAll(closeDb);

const preview = (user: TestUser, token: unknown) =>
  as(user).post('/invitations/preview', { token });
const accept = (user: TestUser, token: unknown) => as(user).post('/invitations/accept', { token });

function expectInvalidInvitation(res: request.Response) {
  expect(expectError(res, 400, 'INVALID_TOKEN')).toEqual({
    code: 'INVALID_TOKEN',
    message: GROUP_INVITE_INVALID_MESSAGE,
    details: [],
  });
}

describe('grupo', () => {
  it('crear, renombrar y eliminar; el creador es el único admin', async () => {
    const ana = await signUp('ana');
    const created = await as(ana).post('', { name: '  Casa  ' });
    expect(created.status).toBe(201);
    const group = groupDetailResponseSchema.parse(created.body).data;
    expect(group).toMatchObject({
      name: 'Casa',
      isAdmin: true,
      inviteExpiresAt: null,
      members: [
        { id: group.myMemberId, name: 'ana', avatarUrl: null, role: 'admin', active: true },
      ],
      balances: {
        ARS: [{ memberId: group.myMemberId, net: '0.00' }],
        USD: [{ memberId: group.myMemberId, net: '0.00' }],
      },
      transfers: { ARS: [], USD: [] },
    });
    const renamed = await as(ana).patch(`/${group.id}`, { name: 'Depto' });
    expect(renamed.status).toBe(200);
    expect(groupDetailResponseSchema.parse(renamed.body).data.name).toBe('Depto');

    expect((await as(ana).delete(`/${group.id}`)).status).toBe(204);
    expectError(await as(ana).get(`/${group.id}`), 404, 'NOT_FOUND');
    expect((await as(ana).get()).body).toEqual({ data: [] });
  });

  it('nombre inválido → 400 sin crear ni cambiar nada', async () => {
    const { id, users } = await newGroup('ana');
    for (const name of ['', '   ', 'x'.repeat(61)]) {
      expectError(await as(users.ana).post('', { name }), 400, 'VALIDATION_ERROR');
      expectError(await as(users.ana).patch(`/${id}`, { name }), 400, 'VALIDATION_ERROR');
    }
    expect((await as(users.ana).get()).body.data).toHaveLength(1);
    expect((await detail(users.ana, id)).name).toBe('Viaje');
  });

  it('las acciones de administrador dan 403 a un miembro y no cambian nada', async () => {
    const { id, users, ids } = await newGroup('ana', 'beto', 'cora');
    const before = await stateOf(users.ana, id);
    for (const res of [
      await as(users.beto).patch(`/${id}`, { name: 'Otro' }),
      await as(users.beto).delete(`/${id}`),
      await as(users.beto).post(`/${id}/invitation`),
      await as(users.beto).delete(`/${id}/invitation`),
      await as(users.beto).delete(`/${id}/members/${ids.cora}`),
      await as(users.beto).delete(`/${id}/members/${ids.beto}`),
    ]) {
      expectError(res, 403, 'FORBIDDEN');
    }
    expect(await stateOf(users.ana, id)).toEqual(before);
    expect((await detail(users.beto, id)).inviteExpiresAt).toBeNull();
  });

  it('nunca muestra emails y sí nombre y foto', async () => {
    const { id, users, ids } = await newGroup('ana', 'beto');
    await getDb()
      .update(usersTable)
      .set({ avatarUrl: 'https://img.example.com/b.webp' })
      .where(eq(usersTable.id, users.beto.userId));
    await as(users.ana).post(`/${id}/expenses`, expense(ids.ana, [ids.beto]));
    const token = await invite(users.ana, id);
    const responses = [
      await as(users.ana).get(),
      await as(users.ana).get(`/${id}`),
      await as(users.ana).get(`/${id}/entries`),
      await preview(users.beto, token),
      await accept(users.beto, token),
    ];
    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(res.text).not.toContain('@');
      expect(res.text).not.toContain(users.beto.userId);
    }
    expect((await detail(users.ana, id)).members[1]).toEqual({
      id: ids.beto,
      name: 'beto',
      avatarUrl: 'https://img.example.com/b.webp',
      role: 'member',
      active: true,
    });
  });
});

describe('acceso', () => {
  const calls = (user: TestUser, id: string, memberId: string, token: string) => {
    const call = as(user);
    return [
      call.get(`/${id}`),
      call.patch(`/${id}`, { name: 'Otro' }),
      call.delete(`/${id}`),
      call.post(`/${id}/invitation`),
      call.delete(`/${id}/invitation`),
      call.post(`/${id}/leave`),
      call.delete(`/${id}/members/${memberId}`),
      call.get(`/${id}/entries`),
      call.post(`/${id}/expenses`, expense(memberId, [memberId])),
      call.patch(`/${id}/expenses/${token}`, expense(memberId, [memberId])),
      call.delete(`/${id}/expenses/${token}`),
      call.post(`/${id}/payments`, payment(memberId, MISSING)),
      call.patch(`/${id}/payments/${token}`, payment(memberId, MISSING)),
      call.delete(`/${id}/payments/${token}`),
    ];
  };

  it('no miembro, ex miembro y grupo inexistente reciben el mismo 404 en todo', async () => {
    const { id, users, ids } = await newGroup('ana', 'beto', 'cora');
    const spent = await as(users.ana).post(`/${id}/expenses`, expense(ids.ana, [ids.ana]));
    const entryId = groupExpenseResponseSchema.parse(spent.body).data.id;
    expect((await as(users.cora).post(`/${id}/leave`)).status).toBe(204);
    const dani = await signUp('dani');
    const before = await stateOf(users.ana, id);
    const expected = expectError(await as(dani).get(`/${MISSING}`), 404, 'NOT_FOUND');

    for (const [user, groupId] of [
      [dani, id],
      [users.cora, id],
      [users.ana, MISSING],
    ] as const) {
      for (const pending of calls(user, groupId, ids.beto, entryId)) {
        expect(expectError(await pending, 404, 'NOT_FOUND')).toEqual(expected);
      }
    }
    expect((await as(dani).get()).body).toEqual({ data: [] });
    expect((await as(users.cora).get()).body).toEqual({ data: [] });
    expect(await stateOf(users.ana, id)).toEqual(before);
  });

  it('sin token 401, sin verificar 403 y cuenta demo 403 en toda la API', async () => {
    const { id, users, ids } = await newGroup('ana', 'beto');
    const token = await invite(users.ana, id);
    const before = await stateOf(users.ana, id);

    expectError(await request(app).get(BASE), 401, 'UNAUTHORIZED');
    expectError(
      await request(app).post(`${BASE}/invitations/accept`).send({ token }),
      401,
      'UNAUTHORIZED',
    );

    const raw = await request(app).post('/api/v1/auth/register').send({
      name: 'Sin verificar',
      email: 'sin@example.com',
      password: 'secreta123',
      timezone: 'America/Argentina/Buenos_Aires',
    });
    const demo = await request(app).post('/api/v1/auth/demo').send({});
    for (const [res, code] of [
      [raw, 'EMAIL_NOT_VERIFIED'],
      [demo, 'DEMO_ACCOUNT'],
    ] as const) {
      const { data } = authResponseSchema.parse(res.body);
      const user = {
        userId: data.user.id,
        name: data.user.name,
        auth: { Authorization: `Bearer ${data.accessToken}` },
      };
      for (const pending of [
        as(user).get(),
        as(user).post('', { name: 'Mío' }),
        preview(user, token),
        accept(user, token),
        ...calls(user, id, ids.beto, MISSING),
      ]) {
        expectError(await pending, 403, code);
      }
    }
    expect(await stateOf(users.ana, id)).toEqual(before);
    expect(await getDb().select().from(expenseGroups)).toHaveLength(1);
  });
});

describe('invitación', () => {
  it('previsualizar, unirse e ir al grupo si ya era miembro', async () => {
    const { id, users } = await newGroup('ana', 'beto');
    const token = await invite(users.ana, id);
    const cora = await signUp('cora');

    const seen = await preview(cora, token);
    expect(seen.status).toBe(200);
    expect(groupInvitationPreviewResponseSchema.parse(seen.body).data).toEqual({
      groupId: id,
      name: 'Viaje',
      adminName: 'ana',
      memberCount: 2,
      alreadyMember: false,
    });
    for (let i = 0; i < 2; i += 1) {
      const res = await accept(cora, token);
      expect(res.status).toBe(200);
      expect(groupInvitationAcceptResponseSchema.parse(res.body).data).toEqual({ groupId: id });
    }
    expect((await detail(users.ana, id)).members.map((m) => m.name)).toEqual([
      'ana',
      'beto',
      'cora',
    ]);
    expect((await preview(cora, token)).body.data).toMatchObject({
      alreadyMember: true,
      memberCount: 3,
    });
    expect((await accept(users.ana, token)).status).toBe(200);
    expect((await detail(users.ana, id)).isAdmin).toBe(true);
  });

  it('guarda solo el hash, lo devuelve una vez, vence a los 7 días y no aparece en logs', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
      vi.spyOn(console, level),
    );
    const { id, users } = await newGroup('ana');
    clock.now = new Date('2026-05-01T12:00:00.000Z');
    const res = await as(users.ana).post(`/${id}/invitation`);
    expect(res.status).toBe(201);
    const { token, expiresAt } = groupInvitationResponseSchema.parse(res.body).data;
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(expiresAt).toBe('2026-05-08T12:00:00.000Z');
    const [row] = await getDb().select().from(expenseGroups);
    expect(row!.inviteTokenHash).toBe(hashToken(token));
    expect(JSON.stringify(row)).not.toContain(token);
    expect((await detail(users.ana, id)).inviteExpiresAt).toBe(expiresAt);
    expect((await as(users.ana).get(`/${id}`)).text).not.toContain(token);

    const beto = await signUp('beto');
    clock.now = new Date('2026-05-08T11:59:59.999Z');
    expect((await preview(beto, token)).status).toBe(200);
    clock.now = new Date(expiresAt);
    expectInvalidInvitation(await preview(beto, token));
    expectInvalidInvitation(await accept(beto, token));
    expect((await detail(users.ana, id)).inviteExpiresAt).toBeNull();
    expect((await detail(users.ana, id)).members).toHaveLength(1);
    for (const spy of logs) expect(JSON.stringify(spy.mock.calls)).not.toContain(token);
  });

  it('un link nuevo invalida el anterior, cancelar lo invalida y todo da el mismo error', async () => {
    const { id, users } = await newGroup('ana');
    const beto = await signUp('beto');
    const first = await invite(users.ana, id);
    const second = await invite(users.ana, id);
    expectInvalidInvitation(await preview(beto, first));
    expectInvalidInvitation(await accept(beto, first));
    expect((await preview(beto, second)).status).toBe(200);

    expect((await as(users.ana).delete(`/${id}/invitation`)).status).toBe(204);
    expect((await as(users.ana).delete(`/${id}/invitation`)).status).toBe(204);
    expect((await detail(users.ana, id)).inviteExpiresAt).toBeNull();
    for (const token of [second, 'cualquiera', '', 'x'.repeat(201), 5, undefined]) {
      expectInvalidInvitation(await preview(beto, token));
      expectInvalidInvitation(await accept(beto, token));
    }
    expect((await detail(users.ana, id)).members).toHaveLength(1);
  });

  it('preview y accept comparten un tope por usuario → 429', async () => {
    const [beto, cora] = [await signUp('beto'), await signUp('cora')];
    for (let i = 0; i < 30; i += 1) {
      expectInvalidInvitation(await (i % 2 ? preview : accept)(beto, 'malo'));
    }
    expectError(await preview(beto, 'malo'), 429, 'RATE_LIMITED');
    expectError(await accept(beto, 'malo'), 429, 'RATE_LIMITED');
    expectInvalidInvitation(await preview(cora, 'malo'));
  });
});

describe('salir, sacar y volver', () => {
  it('con saldo en cualquiera de las dos monedas → 409 sin cambios; saldado, sale y la historia queda', async () => {
    const { id, users, ids } = await newGroup('ana', 'beto', 'cora');
    await as(users.ana).post(
      `/${id}/expenses`,
      expense(ids.ana, [ids.ana, ids.beto], { currency: 'USD' }),
    );
    const before = await stateOf(users.ana, id);
    expect(expectError(await as(users.beto).post(`/${id}/leave`), 409, 'CONFLICT').message).toBe(
      'Para salir, tu saldo tiene que estar en cero en las dos monedas.',
    );
    const removal = await as(users.ana).delete(`/${id}/members/${ids.beto}`);
    expect(expectError(removal, 409, 'CONFLICT').message).toBe(
      'Solo se puede sacar a alguien con saldo cero en las dos monedas.',
    );
    expect(await stateOf(users.ana, id)).toEqual(before);

    await as(users.beto).post(
      `/${id}/payments`,
      payment(ids.beto, ids.ana, { currency: 'USD', amount: '50' }),
    );
    expect((await as(users.beto).post(`/${id}/leave`)).status).toBe(204);
    const data = await detail(users.ana, id);
    expect(data.members.map((m) => [m.name, m.active])).toEqual([
      ['ana', true],
      ['beto', false],
      ['cora', true],
    ]);
    expect(nets(data, 'USD')[ids.beto]).toBe('0.00');
    expect(await entries(users.ana, id)).toHaveLength(2);
    expect((await as(users.ana).get()).body.data[0].memberCount).toBe(2);
  });

  it('el admin saca a un miembro, no puede salir ni sacarse; volver reactiva la misma membresía', async () => {
    const { id, users, ids } = await newGroup('ana', 'beto');
    expectError(await as(users.ana).post(`/${id}/leave`), 409, 'CONFLICT');
    expectError(await as(users.ana).delete(`/${id}/members/${ids.ana}`), 409, 'CONFLICT');
    expect((await as(users.ana).delete(`/${id}/members/${ids.beto}`)).status).toBe(204);
    expectError(await as(users.beto).get(`/${id}`), 404, 'NOT_FOUND');
    // Repetirlo no cambia nada.
    expect((await as(users.ana).delete(`/${id}/members/${ids.beto}`)).status).toBe(204);

    await join(users.beto, await invite(users.ana, id));
    const data = await detail(users.beto, id);
    expect(data.myMemberId).toBe(ids.beto);
    expect(data.members).toHaveLength(2);
    expect(data.members[1]).toMatchObject({ active: true, role: 'member' });
  });

  it('ningún cambio puede dejar con saldo a quien salió', async () => {
    const { id, users, ids } = await newGroup('ana', 'beto', 'cora');
    const spentRes = await as(users.ana).post(
      `/${id}/expenses`,
      expense(ids.ana, [ids.ana, ids.cora]),
    );
    const spent = groupExpenseResponseSchema.parse(spentRes.body).data;
    const paidRes = await as(users.cora).post(
      `/${id}/payments`,
      payment(ids.cora, ids.ana, { amount: '50' }),
    );
    const paid = groupPaymentResponseSchema.parse(paidRes.body).data;
    const otherRes = await as(users.ana).post(`/${id}/expenses`, expense(ids.ana, [ids.beto]));
    const other = groupExpenseResponseSchema.parse(otherRes.body).data;
    const otherPaidRes = await as(users.ana).post(`/${id}/payments`, payment(ids.beto, ids.ana));
    const otherPaid = groupPaymentResponseSchema.parse(otherPaidRes.body).data;
    expect((await as(users.cora).post(`/${id}/leave`)).status).toBe(204);
    const before = await stateOf(users.ana, id);
    const spentPath = `/${id}/expenses/${spent.id}`;
    const paidPath = `/${id}/payments/${paid.id}`;

    for (const res of [
      await as(users.ana).patch(spentPath, expense(ids.ana, [ids.ana, ids.cora], { amount: '90' })),
      await as(users.ana).patch(spentPath, expense(ids.ana, [ids.ana])),
      await as(users.ana).delete(spentPath),
      await as(users.ana).patch(paidPath, payment(ids.cora, ids.ana, { amount: '40' })),
      await as(users.ana).delete(paidPath),
    ]) {
      expect(expectError(res, 409, 'CONFLICT').message).toBe(
        'No se puede: alguien que salió del grupo quedaría con saldo distinto de cero.',
      );
    }
    // Quien salió no entra en movimientos nuevos ni en ediciones de movimientos ajenos a él.
    for (const res of [
      await as(users.ana).post(`/${id}/expenses`, expense(ids.cora, [ids.ana])),
      await as(users.ana).post(`/${id}/expenses`, expense(ids.ana, [ids.cora])),
      await as(users.ana).post(`/${id}/payments`, payment(ids.ana, ids.cora)),
      await as(users.ana).patch(`/${id}/expenses/${other.id}`, expense(ids.ana, [ids.cora])),
      await as(users.ana).patch(`/${id}/expenses/${other.id}`, expense(ids.cora, [ids.beto])),
      await as(users.ana).patch(`/${id}/payments/${otherPaid.id}`, payment(ids.cora, ids.ana)),
    ]) {
      expectError(res, 400, 'VALIDATION_ERROR');
    }
    expect(await stateOf(users.ana, id)).toEqual(before);

    // Ya era parte del movimiento: puede seguir figurando si su saldo no cambia.
    const renamed = await as(users.ana).patch(
      spentPath,
      expense(ids.ana, [ids.ana, ids.cora], { description: 'Cena del viernes' }),
    );
    expect(renamed.status).toBe(200);
    expect(
      (await as(users.ana).patch(paidPath, payment(ids.cora, ids.ana, { amount: '50' }))).status,
    ).toBe(200);
    // Y el resto del grupo sigue operando.
    expect((await as(users.ana).post(`/${id}/expenses`, expense(ids.ana, [ids.beto]))).status).toBe(
      201,
    );
  });

  it('eliminar un grupo con saldos, gente que salió y movimientos borra todo', async () => {
    const { id, users, ids } = await newGroup('ana', 'beto', 'cora');
    await as(users.ana).post(`/${id}/expenses`, expense(ids.ana, [ids.ana, ids.beto]));
    await as(users.ana).post(`/${id}/payments`, payment(ids.beto, ids.ana));
    await as(users.cora).post(`/${id}/leave`);
    expect((await as(users.ana).delete(`/${id}`)).status).toBe(204);
    for (const user of [users.ana, users.beto]) {
      expectError(await as(user).get(`/${id}`), 404, 'NOT_FOUND');
    }
    const counts = await getDb().execute<{ n: number }>(
      `select (select count(*) from expense_groups) + (select count(*) from group_members)
        + (select count(*) from group_expenses) + (select count(*) from group_expense_shares)
        + (select count(*) from group_payments) as n`,
    );
    expect(Number(counts.rows[0]!.n)).toBe(0);
    // Los usuarios quedan.
    expect((await register(app, { email: 'otro@example.com' })).status).toBe(201);
  });
});
