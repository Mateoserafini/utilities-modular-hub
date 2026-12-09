import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  authResponseSchema,
  habitDeleteResponseSchema,
  habitListResponseSchema,
  habitResponseSchema,
} from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { habits } from '../../../db/schema';
import { resetDb } from '../../../test/db';
import { register } from '../../../test/auth-helpers';

// 22:30 del miércoles 9/12 en Buenos Aires = 01:30 del jueves 10/12 en UTC.
let now = new Date('2026-12-10T01:30:00Z');
const app = createApp({ now: () => now });
const BASE = '/api/v1/habits';

beforeEach(async () => {
  await resetDb();
  now = new Date('2026-12-10T01:30:00Z');
});
afterAll(closeDb);

async function session(email = 'ana@example.com') {
  const { data } = authResponseSchema.parse((await register(app, { email })).body);
  return { Authorization: `Bearer ${data.accessToken}` };
}

type Auth = Record<string, string>;
const habitOf = (res: request.Response) => habitResponseSchema.parse(res.body).data;
const create = (auth: Auth, body: object) => request(app).post(BASE).set(auth).send(body);
const list = async (auth: Auth, q = '') =>
  habitListResponseSchema.parse((await request(app).get(`${BASE}${q}`).set(auth)).body);
const toggle = (auth: Auth, id: string, body: object = {}) =>
  request(app).post(`${BASE}/${id}/toggle`).set(auth).send(body);

describe('POST /habits', () => {
  it('crea un hábito diario con defaults y estado inicial', async () => {
    const auth = await session();
    const res = await create(auth, { name: 'Leer', groupName: 'Estudio' });
    expect(res.status).toBe(201);
    expect(habitOf(res)).toMatchObject({
      name: 'Leer',
      groupName: 'Estudio',
      icon: 'check-circle',
      color: '#0f766e',
      frequencyType: 'daily',
      targetDays: null,
      doneToday: false,
      currentStreak: 0,
      bestStreak: 0,
    });
    expect(habitOf(res).week).toHaveLength(7);
  });

  it('crea un hábito semanal con días objetivo', async () => {
    const auth = await session();
    const res = await create(auth, {
      name: 'Gimnasio',
      frequencyType: 'weekdays',
      targetDays: [5, 1, 3],
    });
    expect(habitOf(res).targetDays).toEqual([1, 3, 5]);
  });

  it('semanal sin días → 400', async () => {
    const auth = await session();
    expect(
      (await create(auth, { name: 'X', frequencyType: 'weekdays', targetDays: [] })).status,
    ).toBe(400);
  });
});

describe('POST /habits/:id/toggle', () => {
  it('sin fecha marca "hoy" según la zona horaria del usuario, no UTC', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    const res = await toggle(auth, habit.id);
    expect(res.status).toBe(200);
    const updated = habitOf(res);
    expect(updated).toMatchObject({ doneToday: true, currentStreak: 1, bestStreak: 1 });
    expect(updated.week.at(-1)).toEqual({ date: '2026-12-09', done: true, target: true });
  });

  it('un segundo toggle desmarca', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    await toggle(auth, habit.id);
    expect(habitOf(await toggle(auth, habit.id))).toMatchObject({
      doneToday: false,
      currentStreak: 0,
    });
  });

  it('marcar días anteriores construye la racha', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    await toggle(auth, habit.id, { date: '2026-12-07' });
    await toggle(auth, habit.id, { date: '2026-12-08' });
    // Hoy (9/12) sin marcar: la racha cuenta desde ayer.
    const [h] = (await list(auth)).data;
    expect(h).toMatchObject({ doneToday: false, currentStreak: 2, bestStreak: 2 });
  });

  it('una fecha futura para el usuario → 400 (aunque en UTC ya sea ese día)', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    const res = await toggle(auth, habit.id, { date: '2026-12-10' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.message).toBe(
      'No podés marcar un día que todavía no llegó.',
    );
  });

  it('hábito de otro usuario → 404', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const habit = habitOf(await create(ana, { name: 'Leer' }));
    expect((await toggle(beto, habit.id)).status).toBe(404);
  });
});

describe('GET /habits', () => {
  it('lista los hábitos activos con el estado del día consultado', async () => {
    const auth = await session();
    const a = habitOf(await create(auth, { name: 'Leer' }));
    await create(auth, { name: 'Meditar' });
    await toggle(auth, a.id);
    const body = await list(auth);
    expect(body.meta.date).toBe('2026-12-09');
    expect(body.data.map((h) => [h.name, h.doneToday])).toEqual([
      ['Leer', true],
      ['Meditar', false],
    ]);
  });

  it('acepta una fecha de referencia', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    await toggle(auth, habit.id, { date: '2026-12-05' });
    const body = await list(auth, '?date=2026-12-05');
    expect(body.data[0]).toMatchObject({ doneToday: true, currentStreak: 1 });
  });

  it('no lista hábitos de otros usuarios', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    await create(ana, { name: 'Leer' });
    expect((await list(beto)).data).toHaveLength(0);
  });

  it('al cambiar de día local, el "hoy" avanza', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    await toggle(auth, habit.id);
    now = new Date('2026-12-10T03:30:00Z'); // 00:30 del 10/12 en Buenos Aires
    const [h] = (await list(auth)).data;
    expect(h).toMatchObject({ doneToday: false, currentStreak: 1 });
  });
});

describe('PATCH /habits/:id', () => {
  it('edita nombre, color y frecuencia', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    const res = await request(app)
      .patch(`${BASE}/${habit.id}`)
      .set(auth)
      .send({
        name: 'Leer 20 min',
        color: '#A855F7',
        frequencyType: 'weekdays',
        targetDays: [1, 2, 3, 4, 5],
      });
    expect(habitOf(res)).toMatchObject({
      name: 'Leer 20 min',
      color: '#a855f7',
      frequencyType: 'weekdays',
      targetDays: [1, 2, 3, 4, 5],
    });
  });

  it('pasar a diario borra los días objetivo', async () => {
    const auth = await session();
    const habit = habitOf(
      await create(auth, { name: 'Gym', frequencyType: 'weekdays', targetDays: [1] }),
    );
    const res = await request(app)
      .patch(`${BASE}/${habit.id}`)
      .set(auth)
      .send({ frequencyType: 'daily' });
    expect(habitOf(res).targetDays).toBeNull();
  });

  it('hábito de otro usuario → 404', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const habit = habitOf(await create(ana, { name: 'Leer' }));
    expect(
      (await request(app).patch(`${BASE}/${habit.id}`).set(beto).send({ name: 'X' })).status,
    ).toBe(404);
  });
});

describe('DELETE /habits/:id', () => {
  it('sin registros lo elimina', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    const res = await request(app).delete(`${BASE}/${habit.id}`).set(auth);
    expect(habitDeleteResponseSchema.parse(res.body).data.result).toBe('deleted');
    expect(await getDb().select().from(habits).where(eq(habits.id, habit.id))).toHaveLength(0);
  });

  it('con registros lo archiva y deja de listarse', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    await toggle(auth, habit.id);
    const res = await request(app).delete(`${BASE}/${habit.id}`).set(auth);
    expect(habitDeleteResponseSchema.parse(res.body).data.result).toBe('archived');
    expect((await list(auth)).data).toHaveLength(0);
    expect((await toggle(auth, habit.id)).status).toBe(404);
  });

  it('hábito de otro usuario → 404', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const habit = habitOf(await create(ana, { name: 'Leer' }));
    expect((await request(app).delete(`${BASE}/${habit.id}`).set(beto)).status).toBe(404);
  });
});
