import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiErrorSchema, authResponseSchema, reminderResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb } from '../../../config/db';
import { register } from '../../../test/auth-helpers';
import { resetDb } from '../../../test/db';
import * as repo from '../reminders.repository';

const app = createApp({ now: () => new Date('2026-12-09T15:00:00Z') });
const BASE = '/api/v1/reminders';
let auth: Record<string, string>;

beforeEach(async () => {
  await resetDb();
  const { data } = authResponseSchema.parse((await register(app)).body);
  auth = { Authorization: `Bearer ${data.accessToken}` };
});
afterEach(() => vi.restoreAllMocks());
afterAll(closeDb);

const create = async (body: object) =>
  reminderResponseSchema.parse((await request(app).post(BASE).set(auth).send(body)).body).data.id;

/** El recordatorio se elimina entre el control y el guardado. */
function deleteAfterCheck(id: string) {
  const findOwned = repo.findOwned;
  vi.spyOn(repo, 'findOwned').mockImplementationOnce(async (...args) => {
    const row = await findOwned(...args);
    await request(app).delete(`${BASE}/${id}`).set(auth).expect(204);
    return row;
  });
}

function expectNotFound(res: request.Response) {
  expect(res.status).toBe(404);
  expect(apiErrorSchema.parse(res.body).error).toMatchObject({
    code: 'NOT_FOUND',
    message: 'Recordatorio no encontrado.',
  });
}

describe('recordatorio eliminado mientras se tilda o destilda', () => {
  const daily = { title: 'Agua', date: '2026-12-01', recurrence: 'daily' };
  const once = { title: 'Turno' };

  it('tildar una ocurrencia → 404', async () => {
    const id = await create(daily);
    deleteAfterCheck(id);
    expectNotFound(
      await request(app).post(`${BASE}/${id}/complete`).set(auth).send({ date: '2026-12-09' }),
    );
  });

  it('tildar uno sin repetición → 404', async () => {
    const id = await create(once);
    deleteAfterCheck(id);
    expectNotFound(await request(app).post(`${BASE}/${id}/complete`).set(auth).send({}));
  });

  it('destildar (con y sin repetición) → 404', async () => {
    for (const [body, query] of [
      [daily, '?date=2026-12-09'],
      [once, ''],
    ] as const) {
      const id = await create(body);
      deleteAfterCheck(id);
      expectNotFound(await request(app).delete(`${BASE}/${id}/complete${query}`).set(auth));
      vi.restoreAllMocks();
    }
  });
});
