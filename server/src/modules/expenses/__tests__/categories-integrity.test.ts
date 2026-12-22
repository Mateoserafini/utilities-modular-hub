import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiErrorSchema,
  authResponseSchema,
  categoryListResponseSchema,
  transactionResponseSchema,
} from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { register } from '../../../test/auth-helpers';
import { resetDb } from '../../../test/db';
import * as repo from '../categories.repository';

const app = createApp();
const CATEGORIES = '/api/v1/expenses/categories';
const TRANSACTIONS = '/api/v1/expenses/transactions';

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());
afterAll(closeDb);

async function session(email = 'ana@example.com') {
  const { data } = authResponseSchema.parse((await register(app, { email })).body);
  return { id: data.user.id, auth: { Authorization: `Bearer ${data.accessToken}` } };
}
type Session = Awaited<ReturnType<typeof session>>;
const categories = async (s: Session) =>
  categoryListResponseSchema.parse((await request(app).get(CATEGORIES).set(s.auth)).body).data;
const categoryId = async (s: Session, name: string) =>
  (await categories(s)).find((c) => c.name === name)!.id;
const spend = (s: Session, category: string) =>
  request(app)
    .post(TRANSACTIONS)
    .set(s.auth)
    .send({ type: 'expense', amount: '10', categoryId: category });
const transactions = async (s: Session) =>
  (await request(app).get(TRANSACTIONS).set(s.auth)).body.data as { category: { id: string } }[];

/** La categoría se elimina entre el control y el guardado. */
function deleteAfterCheck(s: Session, id: string) {
  const findActive = repo.findActive;
  vi.spyOn(repo, 'findActive').mockImplementationOnce(async (...args) => {
    const row = await findActive(...args);
    await request(app).delete(`${CATEGORIES}/${id}`).set(s.auth).expect(200);
    return row;
  });
}

function expectError(res: request.Response, status: number, code: string, message: string) {
  expect(res.status).toBe(status);
  expect(apiErrorSchema.parse(res.body).error).toMatchObject({ code, message });
}

describe('el repositorio solo toca categorías del dueño', () => {
  it('countTransactions, archive y hardDelete ignoran a otro usuario', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const used = await categoryId(ana, 'Comida');
    const unused = await categoryId(ana, 'Suscripciones');
    await spend(ana, used).expect(201);
    const ids = async () => (await categories(ana)).map((c) => c.id);

    expect(await repo.countTransactions(getDb(), beto.id, used)).toBe(0);
    expect(await repo.countTransactions(getDb(), ana.id, used)).toBe(1);

    await repo.archive(getDb(), beto.id, used);
    await repo.hardDelete(getDb(), beto.id, unused);
    expect(await ids()).toEqual(expect.arrayContaining([used, unused]));

    await repo.archive(getDb(), ana.id, used);
    await repo.hardDelete(getDb(), ana.id, unused);
    expect(await ids()).not.toContain(used);
    expect(await ids()).not.toContain(unused);
  });
});

describe('borrado concurrente de categorías', () => {
  it('al crear un movimiento con una categoría recién eliminada → 404 y no guarda nada', async () => {
    const ana = await session();
    const id = await categoryId(ana, 'Comida');
    deleteAfterCheck(ana, id);
    expectError(await spend(ana, id), 404, 'NOT_FOUND', 'Categoría no encontrada.');
    expect(await transactions(ana)).toEqual([]);
  });

  it('al pasar un movimiento a una categoría recién eliminada → 404 y no cambia', async () => {
    const ana = await session();
    const from = await categoryId(ana, 'Comida');
    const to = await categoryId(ana, 'Suscripciones');
    const tx = transactionResponseSchema.parse((await spend(ana, from)).body).data;
    deleteAfterCheck(ana, to);
    const res = await request(app)
      .patch(`${TRANSACTIONS}/${tx.id}`)
      .set(ana.auth)
      .send({ categoryId: to });
    expectError(res, 404, 'NOT_FOUND', 'Categoría no encontrada.');
    expect((await transactions(ana))[0]!.category.id).toBe(from);
  });

  it('al eliminar una categoría que recibe un movimiento en el medio → 409 y queda activa', async () => {
    const ana = await session();
    const id = await categoryId(ana, 'Comida');
    await spend(ana, id).expect(201);
    // El control no vio el movimiento que entró después.
    vi.spyOn(repo, 'countTransactions').mockResolvedValueOnce(0);
    const res = await request(app).delete(`${CATEGORIES}/${id}`).set(ana.auth);
    expectError(
      res,
      409,
      'CONFLICT',
      'La categoría recibió un movimiento mientras se eliminaba. Volvé a intentar.',
    );
    expect((await categories(ana)).map((c) => c.id)).toContain(id);
  });
});
