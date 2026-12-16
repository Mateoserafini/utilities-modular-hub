import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { authResponseSchema, reminderResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb } from '../../../config/db';
import { register } from '../../../test/auth-helpers';
import { resetDb } from '../../../test/db';

const app = createApp({ now: () => new Date('2026-12-09T15:00:00Z') });
const BASE = '/api/v1/reminders';

beforeEach(resetDb);
afterAll(closeDb);

async function session() {
  const { data } = authResponseSchema.parse((await register(app)).body);
  return { Authorization: `Bearer ${data.accessToken}` };
}

const reminderOf = (res: request.Response) => reminderResponseSchema.parse(res.body).data;

describe('notifyBeforeMinutes', () => {
  it('vale 0 al crear sin enviarlo', async () => {
    const auth = await session();
    const res = await request(app).post(BASE).set(auth).send({ title: 'Pan' });
    expect(res.status).toBe(201);
    expect(reminderOf(res).notifyBeforeMinutes).toBe(0);
  });

  it('se guarda lo enviado, incluido null (sin aviso), y aparece en el listado', async () => {
    const auth = await session();
    const a = await request(app)
      .post(BASE)
      .set(auth)
      .send({ title: 'A', date: '2026-12-10', time: '09:00', notifyBeforeMinutes: 15 });
    const b = await request(app)
      .post(BASE)
      .set(auth)
      .send({ title: 'B', date: '2026-12-10', time: '09:00', notifyBeforeMinutes: null });
    expect(reminderOf(a).notifyBeforeMinutes).toBe(15);
    expect(reminderOf(b).notifyBeforeMinutes).toBeNull();
    const list = await request(app).get(BASE).set(auth);
    expect(
      list.body.data.map((r: { notifyBeforeMinutes: number | null }) => r.notifyBeforeMinutes),
    ).toEqual([15, null]);
  });

  it('PATCH lo cambia y, si no se envía, lo conserva', async () => {
    const auth = await session();
    const created = reminderOf(
      await request(app)
        .post(BASE)
        .set(auth)
        .send({ title: 'A', date: '2026-12-10', time: '09:00', notifyBeforeMinutes: 30 }),
    );
    const renamed = await request(app)
      .patch(`${BASE}/${created.id}`)
      .set(auth)
      .send({ title: 'B' });
    expect(reminderOf(renamed).notifyBeforeMinutes).toBe(30);
    const changed = await request(app)
      .patch(`${BASE}/${created.id}`)
      .set(auth)
      .send({ notifyBeforeMinutes: null });
    expect(reminderOf(changed).notifyBeforeMinutes).toBeNull();
  });

  it('un valor fuera de 0..1440 → 400 y no cambia nada', async () => {
    const auth = await session();
    const created = reminderOf(
      await request(app).post(BASE).set(auth).send({ title: 'A', notifyBeforeMinutes: 5 }),
    );
    expect(
      (await request(app).post(BASE).set(auth).send({ title: 'X', notifyBeforeMinutes: 1441 }))
        .status,
    ).toBe(400);
    const bad = await request(app)
      .patch(`${BASE}/${created.id}`)
      .set(auth)
      .send({ notifyBeforeMinutes: -1 });
    expect(bad.status).toBe(400);
    const list = await request(app).get(BASE).set(auth);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].notifyBeforeMinutes).toBe(5);
  });
});
