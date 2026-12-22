import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_HABIT_COLOR,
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
      color: DEFAULT_HABIT_COLOR,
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
    const res = await create(auth, { name: 'X', frequencyType: 'weekdays', targetDays: [] });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect((await list(auth)).data).toEqual([]);
  });
});

describe('hábitos sin sesión', () => {
  it('todos los endpoints sin token → 401 UNAUTHORIZED', async () => {
    const id = '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f';
    for (const res of [
      await request(app).get(BASE),
      await request(app).post(BASE).send({ name: 'Leer' }),
      await request(app).patch(`${BASE}/${id}`).send({ name: 'X' }),
      await request(app).post(`${BASE}/${id}/toggle`).send({}),
      await request(app).delete(`${BASE}/${id}`),
    ]) {
      expect(res.status).toBe(401);
      expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    }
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
    const error = apiErrorSchema.parse(res.body).error;
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.message).toBe('No podés marcar un día que todavía no llegó.');
    expect((await list(auth)).data[0]).toMatchObject({ doneToday: false, currentStreak: 0 });
  });

  it('una fecha que no existe (2026-02-30) → 400 y no marca nada', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    const res = await toggle(auth, habit.id, { date: '2026-02-30' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect((await list(auth)).data[0]!.week.every((d) => !d.done)).toBe(true);
  });

  it('hábito de otro usuario → 404', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const habit = habitOf(await create(ana, { name: 'Leer' }));
    expect((await toggle(beto, habit.id)).status).toBe(404);
    expect((await list(ana)).data[0]).toMatchObject({ doneToday: false, currentStreak: 0 });
  });

  it('dos toggles simultáneos sin marcar o ya marcados nunca devuelven 500', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    const [a, b] = await Promise.all([toggle(auth, habit.id), toggle(auth, habit.id)]);
    expect([a.status, b.status]).toEqual([200, 200]);

    const [c, d] = await Promise.all([toggle(auth, habit.id), toggle(auth, habit.id)]);
    expect([c.status, d.status]).toEqual([200, 200]);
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

describe('zona horaria y ventana semanal', () => {
  it('al cambiar la zona horaria del usuario, "hoy" sigue la nueva zona', async () => {
    const auth = await session();
    expect((await list(auth)).meta.date).toBe('2026-12-09');
    const res = await request(app).patch('/api/v1/users/me').set(auth).send({ timezone: 'UTC' });
    expect(res.status).toBe(200);
    expect((await list(auth)).meta.date).toBe('2026-12-10');
  });

  it('la semana abarca 7 días: el de hace 6 días entra y el de hace 7 queda fuera', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    await toggle(auth, habit.id, { date: '2026-12-03' });
    await toggle(auth, habit.id, { date: '2026-12-02' });
    const { week } = (await list(auth)).data[0]!;
    expect(week.map((d) => d.date)).toEqual([
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
    ]);
    expect(week.filter((d) => d.done).map((d) => d.date)).toEqual(['2026-12-03']);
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

  it('pasar a semanal sin días objetivo → 400 y el hábito sigue diario', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    const res = await request(app)
      .patch(`${BASE}/${habit.id}`)
      .set(auth)
      .send({ frequencyType: 'weekdays' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect((await list(auth)).data[0]).toMatchObject({ frequencyType: 'daily', targetDays: null });
  });

  it('body vacío → 400', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    const res = await request(app).patch(`${BASE}/${habit.id}`).set(auth).send({});
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('hábito de otro usuario → 404 y no cambia', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const habit = habitOf(await create(ana, { name: 'Leer' }));
    expect(
      (await request(app).patch(`${BASE}/${habit.id}`).set(beto).send({ name: 'X' })).status,
    ).toBe(404);
    expect((await list(ana)).data[0]!.name).toBe('Leer');
  });

  it('PATCH parcial en hábito semanal conserva targetDays y targetDays: null se rechaza con 400 (MED-09)', async () => {
    const auth = await session();
    const habit = habitOf(
      await create(auth, { name: 'Gym', frequencyType: 'weekdays', targetDays: [1, 3, 5] }),
    );
    const partial = await request(app)
      .patch(`${BASE}/${habit.id}`)
      .set(auth)
      .send({ frequencyType: 'weekdays', name: 'Gimnasio' });
    expect(partial.status).toBe(200);
    expect(habitOf(partial)).toMatchObject({
      name: 'Gimnasio',
      frequencyType: 'weekdays',
      targetDays: [1, 3, 5],
    });

    const cleared = await request(app)
      .patch(`${BASE}/${habit.id}`)
      .set(auth)
      .send({ targetDays: null });
    expect(cleared.status).toBe(400);
    expect(apiErrorSchema.parse(cleared.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('PATCH sobre hábito archivado → 404 y rutas con id no-UUID o date inválida → 400', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    await toggle(auth, habit.id);
    await request(app).delete(`${BASE}/${habit.id}`).set(auth);

    expect((await request(app).patch(`${BASE}/${habit.id}`).set(auth).send({ name: 'X' })).status).toBe(
      404,
    );
    expect((await request(app).get(`${BASE}?date=invalida`).set(auth)).status).toBe(400);
    for (const res of [
      await request(app).patch(`${BASE}/no-es-uuid`).set(auth).send({ name: 'X' }),
      await request(app).delete(`${BASE}/no-es-uuid`).set(auth),
      await request(app).post(`${BASE}/no-es-uuid/toggle`).set(auth).send({}),
    ]) {
      expect(res.status).toBe(400);
      expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('cambiar de zona horaria con un check-in que queda futuro no rompe currentStreak', async () => {
    const auth = await session();
    await request(app).patch('/api/v1/users/me').set(auth).send({ timezone: 'UTC' });
    const habit = habitOf(await create(auth, { name: 'Leer' }));
    // En UTC es 2026-12-10; marcamos hoy.
    await toggle(auth, habit.id);
    // Volvemos a Buenos Aires (2026-12-09): el log del 10/12 queda futuro.
    await request(app)
      .patch('/api/v1/users/me')
      .set(auth)
      .send({ timezone: 'America/Argentina/Buenos_Aires' });
    const body = await list(auth);
    expect(body.meta.date).toBe('2026-12-09');
    expect(body.data[0]).toMatchObject({ doneToday: false, currentStreak: 0 });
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

describe('fechas futuras y días que no tocan', () => {
  // "Hoy" del usuario es el miércoles 9/12/2026.
  const onlyMonday = { name: 'Gym', frequencyType: 'weekdays', targetDays: [1] };
  const doneDates = async (auth: Auth) =>
    (await list(auth)).data[0]!.week.filter((d) => d.done).map((d) => d.date);

  it('GET ?date= posterior a "hoy" del usuario → 400; el de hoy se acepta', async () => {
    const auth = await session();
    const res = await request(app).get(`${BASE}?date=2026-12-10`).set(auth);
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'No podés consultar un día que todavía no llegó.',
    });
    expect((await list(auth, '?date=2026-12-09')).meta.date).toBe('2026-12-09');
  });

  it('marcar un día que no le toca (con o sin fecha) → 400 y no guarda nada', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, onlyMonday));
    for (const body of [{}, { date: '2026-12-08' }]) {
      const res = await toggle(auth, habit.id, body);
      expect(res.status).toBe(400);
      expect(apiErrorSchema.parse(res.body).error).toMatchObject({
        code: 'VALIDATION_ERROR',
        message: 'Ese día no le toca a este hábito.',
      });
    }
    expect(await doneDates(auth)).toEqual([]);

    expect((await toggle(auth, habit.id, { date: '2026-12-07' })).status).toBe(200);
    expect(await doneDates(auth)).toEqual(['2026-12-07']);
  });

  it('se puede desmarcar una marca vieja guardada en un día que hoy no toca', async () => {
    const auth = await session();
    const habit = habitOf(await create(auth, { name: 'Gym' }));
    await toggle(auth, habit.id, { date: '2026-12-08' });
    await request(app).patch(`${BASE}/${habit.id}`).set(auth).send(onlyMonday);
    expect((await toggle(auth, habit.id, { date: '2026-12-08' })).status).toBe(200);
    expect(await doneDates(auth)).toEqual([]);
  });
});
