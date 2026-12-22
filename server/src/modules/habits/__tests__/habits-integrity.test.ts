import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiErrorSchema,
  authResponseSchema,
  habitListResponseSchema,
  habitResponseSchema,
} from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { register } from '../../../test/auth-helpers';
import { resetDb } from '../../../test/db';
import * as repo from '../habits.repository';

const app = createApp();
const BASE = '/api/v1/habits';

beforeEach(resetDb);
afterEach(() => vi.restoreAllMocks());
afterAll(closeDb);

async function session(email = 'ana@example.com') {
  const { data } = authResponseSchema.parse((await register(app, { email })).body);
  return { id: data.user.id, auth: { Authorization: `Bearer ${data.accessToken}` } };
}
type Session = Awaited<ReturnType<typeof session>>;
const create = async (s: Session) =>
  habitResponseSchema.parse((await request(app).post(BASE).set(s.auth).send({ name: 'Leer' })).body)
    .data;
const list = async (s: Session) =>
  habitListResponseSchema.parse((await request(app).get(BASE).set(s.auth)).body).data;
const toggle = (s: Session, id: string) =>
  request(app).post(`${BASE}/${id}/toggle`).set(s.auth).send({});

describe('el repositorio solo toca hábitos del dueño', () => {
  it('countLogs, archive y hardDelete ignoran a otro usuario', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const { id } = await create(ana);
    await toggle(ana, id);

    expect(await repo.countLogs(getDb(), beto.id, id)).toBe(0);
    expect(await repo.countLogs(getDb(), ana.id, id)).toBe(1);

    await repo.archive(getDb(), beto.id, id);
    await repo.hardDelete(getDb(), beto.id, id);
    expect(await list(ana)).toHaveLength(1);

    await repo.archive(getDb(), ana.id, id);
    expect(await list(ana)).toEqual([]);
    expect(await repo.countLogs(getDb(), ana.id, id)).toBe(1);
    await repo.hardDelete(getDb(), ana.id, id);
    expect(await repo.countLogs(getDb(), ana.id, id)).toBe(0);
  });
});

describe('hábito eliminado mientras se marca', () => {
  it('→ 404 en lugar de un error interno', async () => {
    const ana = await session();
    const { id } = await create(ana);
    const findActive = repo.findActive;
    vi.spyOn(repo, 'findActive').mockImplementationOnce(async (...args) => {
      const row = await findActive(...args);
      await request(app).delete(`${BASE}/${id}`).set(ana.auth).expect(200);
      return row;
    });
    const res = await toggle(ana, id);
    expect(res.status).toBe(404);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject({
      code: 'NOT_FOUND',
      message: 'Hábito no encontrado.',
    });
    expect(await list(ana)).toEqual([]);
  });
});
