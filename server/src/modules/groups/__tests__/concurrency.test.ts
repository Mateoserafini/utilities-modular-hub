import pg from 'pg';
import { eq, sql } from 'drizzle-orm';
import type request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDb, getDb, isForeignKeyViolation, isUniqueViolation } from '../../../config/db';
import {
  groupExpenses,
  groupExpenseShares,
  groupMembers,
  groupPayments,
  users as usersTable,
} from '../../../db/schema';
import { resetDb } from '../../../test/db';
import {
  as,
  clock,
  detail,
  expectError,
  expense,
  invite,
  newGroup,
  payment,
  signUp,
} from './helpers';

beforeEach(async () => {
  clock.now = null;
  await resetDb();
});
afterAll(closeDb);

/** Candado tomado por la prueba en curso: si falla antes de soltarlo, no bloquea a las demás. */
let held: pg.Client | undefined;

async function releaseGroupLock() {
  const client = held;
  held = undefined;
  if (!client) return;
  await client.query('commit');
  await client.end();
}

/** Otra conexión toma el candado del grupo: las mutaciones tienen que esperarla. */
async function holdGroupLock(groupId: string) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  held = client;
  await client.query('begin');
  await client.query('select 1 from expense_groups where id = $1 for update', [groupId]);
  return { client, release: releaseGroupLock };
}

async function waitForLockWaiters(n: number) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const res = await getDb().execute<{ n: number }>(
      sql`select count(*)::int as n from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`,
    );
    if (res.rows[0]!.n >= n) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Nadie quedó esperando el candado (se esperaban ${n}).`);
}

/** Los pedidos de supertest no salen hasta que se les pide el resultado. */
const inFlight: Promise<unknown>[] = [];
const start = (pending: request.Test) => {
  const sent = pending.then((res) => res);
  inFlight.push(sent);
  return sent;
};

/** Si la prueba falló a mitad: suelta el candado y espera sus pedidos antes del próximo reset. */
afterEach(async () => {
  await releaseGroupLock();
  await Promise.allSettled(inFlight.splice(0));
});

/** Miembros de relleno cargados directo en la base, para llegar al tope sin registrar 50 cuentas. */
async function fillMembers(groupId: string, count: number) {
  const rows = await getDb()
    .insert(usersTable)
    .values(
      Array.from({ length: count }, (_, i) => ({
        name: `Relleno ${i}`,
        email: `relleno${i}@example.com`,
        emailVerified: true,
      })),
    )
    .returning({ id: usersTable.id });
  await getDb()
    .insert(groupMembers)
    .values(rows.map((row) => ({ groupId, userId: row.id, role: 'member' })));
}

describe('concurrencia', () => {
  it('dos accept simultáneos con 49 miembros: entra uno solo', async () => {
    const { id, users } = await newGroup('ana');
    await fillMembers(id, 48);
    const [beto, cora] = [await signUp('beto'), await signUp('cora')];
    const token = await invite(users.ana, id);

    const lock = await holdGroupLock(id);
    const pending = [beto, cora].map((user) =>
      start(as(user).post('/invitations/accept', { token })),
    );
    await waitForLockWaiters(2);
    await lock.release();
    const results = await Promise.all(pending);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const data = await detail(users.ana, id);
    expect(data.members.filter((m) => m.active)).toHaveLength(50);
    expectError(
      results.find((r) => r.status === 409)!,
      409,
      'CONFLICT',
    );
    // Quien ya es miembro puede seguir usando el link con el grupo lleno.
    expect((await as(users.ana).post('/invitations/accept', { token })).status).toBe(200);
  });

  it('salir primero y cargar un gasto después: sale y el gasto se rechaza', async () => {
    const { id, users, ids } = await newGroup('ana', 'beto');
    const lock = await holdGroupLock(id);
    const leaving = start(as(users.beto).post(`/${id}/leave`));
    await waitForLockWaiters(1);
    const spending = start(as(users.ana).post(`/${id}/expenses`, expense(ids.ana, [ids.beto])));
    await waitForLockWaiters(2);
    await lock.release();

    expect((await leaving).status).toBe(204);
    expectError(await spending, 400, 'VALIDATION_ERROR');
    expect((await detail(users.ana, id)).transfers.ARS).toEqual([]);
  });

  it('cargar un gasto primero y salir después: se guarda y no puede salir', async () => {
    const { id, users, ids } = await newGroup('ana', 'beto');
    const lock = await holdGroupLock(id);
    const spending = start(as(users.ana).post(`/${id}/expenses`, expense(ids.ana, [ids.beto])));
    await waitForLockWaiters(1);
    const leaving = start(as(users.beto).post(`/${id}/leave`));
    await waitForLockWaiters(2);
    await lock.release();

    expect((await spending).status).toBe(201);
    expectError(await leaving, 409, 'CONFLICT');
    expect((await detail(users.beto, id)).transfers.ARS).toHaveLength(1);
  });

  it('el grupo se elimina mientras otros esperan el candado: 404, nunca 500', async () => {
    const { id, users, ids } = await newGroup('ana', 'beto');
    const cora = await signUp('cora');
    const token = await invite(users.ana, id);
    const lock = await holdGroupLock(id);
    const spending = start(as(users.beto).post(`/${id}/expenses`, expense(ids.beto, [ids.ana])));
    const paying = start(as(users.beto).post(`/${id}/payments`, payment(ids.beto, ids.ana)));
    const joining = start(as(cora).post('/invitations/accept', { token }));
    await waitForLockWaiters(3);
    await lock.client.query('delete from expense_groups where id = $1', [id]);
    await lock.release();

    expectError(await spending, 404, 'NOT_FOUND');
    expectError(await paying, 404, 'NOT_FOUND');
    expectError(await joining, 400, 'INVALID_TOKEN');
  });

  it('el link se cancela mientras se acepta: no entra', async () => {
    const { id, users } = await newGroup('ana');
    const beto = await signUp('beto');
    const token = await invite(users.ana, id);
    const lock = await holdGroupLock(id);
    const joining = start(as(beto).post('/invitations/accept', { token }));
    await waitForLockWaiters(1);
    await lock.client.query(
      'update expense_groups set invite_token_hash = null, invite_expires_at = null where id = $1',
      [id],
    );
    await lock.release();

    expectError(await joining, 400, 'INVALID_TOKEN');
    expect((await detail(users.ana, id)).members).toHaveLength(1);
  });

  it('generar dos links a la vez: queda válido uno solo', async () => {
    const { id, users } = await newGroup('ana');
    const beto = await signUp('beto');
    const tokens = await Promise.all([invite(users.ana, id), invite(users.ana, id)]);
    const statuses = [];
    for (const token of tokens) {
      statuses.push((await as(beto).post('/invitations/preview', { token })).status);
    }
    expect(statuses.sort()).toEqual([200, 400]);
  });
});

describe('restricciones en la base', () => {
  const rejects = async (action: Promise<unknown>, matches: (err: unknown) => boolean) => {
    const err = await action.then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(matches(err)).toBe(true);
  };

  it('pagador, participantes, autor y partes de un pago son del mismo grupo; un solo admin', async () => {
    const own = await newGroup('ana', 'beto');
    const other = await newGroup('cora');
    const db = getDb();
    const base = { groupId: own.id, amount: '1.00', currency: 'ARS', occurredAt: '2026-01-01' };
    const fk = (name: string) => (err: unknown) => isForeignKeyViolation(err, name);
    const expenseRow = {
      ...base,
      description: 'x',
      paidByMemberId: own.ids.ana,
      createdByMemberId: own.ids.ana,
    };

    await rejects(
      db.insert(groupExpenses).values({ ...expenseRow, paidByMemberId: other.ids.cora }),
      fk('group_expenses_payer_fk'),
    );
    await rejects(
      db.insert(groupExpenses).values({ ...expenseRow, createdByMemberId: other.ids.cora }),
      fk('group_expenses_creator_fk'),
    );
    const [saved] = await db.insert(groupExpenses).values(expenseRow).returning();
    await rejects(
      db
        .insert(groupExpenseShares)
        .values({ groupId: own.id, expenseId: saved!.id, memberId: other.ids.cora, amount: '1' }),
      fk('group_expense_shares_member_fk'),
    );
    const paymentRow = {
      ...base,
      fromMemberId: own.ids.ana,
      toMemberId: own.ids.beto,
      createdByMemberId: own.ids.ana,
    };
    for (const [column, name] of [
      ['fromMemberId', 'group_payments_from_fk'],
      ['toMemberId', 'group_payments_to_fk'],
      ['createdByMemberId', 'group_payments_creator_fk'],
    ] as const) {
      await rejects(
        db.insert(groupPayments).values({ ...paymentRow, [column]: other.ids.cora }),
        fk(name),
      );
    }
    await rejects(
      db.update(groupMembers).set({ role: 'admin' }).where(eq(groupMembers.id, own.ids.beto)),
      isUniqueViolation,
    );
    // Un usuario con membresía no se puede borrar por debajo del grupo.
    await rejects(
      db.delete(usersTable).where(eq(usersTable.id, own.users.beto.userId)),
      fk('group_members_user_id_users_id_fk'),
    );
  });
});
