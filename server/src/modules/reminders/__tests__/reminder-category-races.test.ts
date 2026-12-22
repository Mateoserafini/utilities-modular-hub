import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiErrorSchema,
  authResponseSchema,
  reminderCategoryListResponseSchema,
  reminderListResponseSchema,
  reminderResponseSchema,
} from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb } from '../../../config/db';
import { register } from '../../../test/auth-helpers';
import { resetDb } from '../../../test/db';
import * as categories from '../categories.repository';
import * as repo from '../reminders.repository';

const app = createApp();
const REMINDERS = '/api/v1/reminders';
const MISSING = '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f';
let auth: Record<string, string>;

beforeEach(async () => {
  await resetDb();
  const { data } = authResponseSchema.parse((await register(app)).body);
  auth = { Authorization: `Bearer ${data.accessToken}` };
});
afterEach(() => vi.restoreAllMocks());
afterAll(closeDb);

const list = async () =>
  reminderListResponseSchema.parse((await request(app).get(REMINDERS).set(auth)).body).data;
const create = (body: object) => request(app).post(REMINDERS).set(auth).send(body);
const patch = (id: string, body: object) =>
  request(app).patch(`${REMINDERS}/${id}`).set(auth).send(body);

function expectInvalidCategory(res: request.Response) {
  expect(res.status).toBe(400);
  expect(apiErrorSchema.parse(res.body).error).toMatchObject({
    code: 'VALIDATION_ERROR',
    message: 'Elegí una categoría válida.',
  });
}

describe('categoría eliminada mientras se guarda un recordatorio', () => {
  it('al crear, entre el control y el alta → 400 y no guarda nada', async () => {
    vi.spyOn(categories, 'exists').mockResolvedValue(true);
    expectInvalidCategory(await create({ title: 'Turno', categoryId: MISSING }));
    expect(await list()).toEqual([]);
  });

  it('al editar, entre el control y el guardado → 400 y no cambia nada', async () => {
    const { id } = reminderResponseSchema.parse((await create({ title: 'Turno' })).body).data;
    vi.spyOn(categories, 'exists').mockResolvedValue(true);
    expectInvalidCategory(await patch(id, { title: 'Otro', categoryId: MISSING }));
    expect(await list()).toMatchObject([{ id, title: 'Turno', categoryId: null }]);
  });

  it('al editar sin tocar la categoría, guarda el cambio y queda sin categoría', async () => {
    const cats = reminderCategoryListResponseSchema.parse(
      (await request(app).get(`${REMINDERS}/categories`).set(auth)).body,
    ).data;
    const categoryId = cats[0]!.id;
    const created = await create({ title: 'Turno', categoryId });
    const { id } = reminderResponseSchema.parse(created.body).data;
    const findOwned = repo.findOwned;
    vi.spyOn(repo, 'findOwned').mockImplementationOnce(async (...args) => {
      const row = await findOwned(...args);
      await request(app).delete(`${REMINDERS}/categories/${categoryId}`).set(auth).expect(204);
      return row;
    });
    const res = await patch(id, { title: 'Turno nuevo' });
    expect(res.status).toBe(200);
    expect(await list()).toMatchObject([{ id, title: 'Turno nuevo', categoryId: null }]);
  });
});
