import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  authResponseSchema,
  reminderListResponseSchema,
  reminderResponseSchema,
} from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { reminderCompletions, reminders } from '../../../db/schema';
import { resetDb } from '../../../test/db';
import { register } from '../../../test/auth-helpers';

// 22:30 del miércoles 9/12 en Buenos Aires = 01:30 del jueves 10/12 en UTC.
let now = new Date('2026-12-10T01:30:00Z');
const app = createApp({ now: () => now });
const BASE = '/api/v1/reminders';
const MISSING = '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f';

beforeEach(async () => {
  await resetDb();
  now = new Date('2026-12-10T01:30:00Z');
});
afterAll(closeDb);

type Auth = Record<string, string>;

async function session(email = 'ana@example.com'): Promise<Auth> {
  const { data } = authResponseSchema.parse((await register(app, { email })).body);
  return { Authorization: `Bearer ${data.accessToken}` };
}

const reminderOf = (res: request.Response) => reminderResponseSchema.parse(res.body).data;
const create = (auth: Auth, body: object) => request(app).post(BASE).set(auth).send(body);
const list = async (auth: Auth) =>
  reminderListResponseSchema.parse((await request(app).get(BASE).set(auth)).body);
const complete = (auth: Auth, id: string, body: object = {}) =>
  request(app).post(`${BASE}/${id}/complete`).set(auth).send(body);
const undo = (auth: Auth, id: string, query = '') =>
  request(app).delete(`${BASE}/${id}/complete${query}`).set(auth);
const patch = (auth: Auth, id: string, body: object) =>
  request(app).patch(`${BASE}/${id}`).set(auth).send(body);

function expectError(res: request.Response, status: number, code: string, message?: string) {
  expect(res.status).toBe(status);
  const { error } = apiErrorSchema.parse(res.body);
  expect(error.code).toBe(code);
  if (message) expect(error.message).toBe(message);
}

const weekly = { title: 'Gym', date: '2026-12-01', recurrence: 'weekly', weekdays: [3, 1] };
const daily = { title: 'Tomar agua', date: '2026-12-01', recurrence: 'daily' };

describe('recordatorios sin sesión', () => {
  it('todos los endpoints sin token → 401 UNAUTHORIZED', async () => {
    for (const res of [
      await request(app).get(BASE),
      await request(app).post(BASE).send({ title: 'x' }),
      await request(app).patch(`${BASE}/${MISSING}`).send({ title: 'x' }),
      await request(app).delete(`${BASE}/${MISSING}`),
      await request(app).post(`${BASE}/${MISSING}/complete`).send({}),
      await request(app).delete(`${BASE}/${MISSING}/complete`),
    ]) {
      expectError(res, 401, 'UNAUTHORIZED');
    }
  });
});

describe('POST /reminders', () => {
  it('crea una nota suelta con defaults', async () => {
    const auth = await session();
    const res = await create(auth, { title: '  Comprar pan ' });
    expect(res.status).toBe(201);
    expect(reminderOf(res)).toMatchObject({
      title: 'Comprar pan',
      notes: null,
      date: null,
      time: null,
      recurrence: 'none',
      weekdays: null,
      doneAt: null,
      completions: [],
    });
  });

  it('crea uno con fecha, hora y notas; la hora vuelve como HH:MM', async () => {
    const auth = await session();
    const res = await create(auth, {
      title: 'Médico',
      date: '2027-02-10',
      time: '09:30',
      notes: 'Llevar estudios',
    });
    expect(reminderOf(res)).toMatchObject({
      date: '2027-02-10',
      time: '09:30',
      notes: 'Llevar estudios',
    });
  });

  it('crea uno semanal con los días ordenados', async () => {
    const auth = await session();
    expect(reminderOf(await create(auth, weekly))).toMatchObject({
      recurrence: 'weekly',
      weekdays: [1, 3],
    });
  });

  it('ignora el userId del body: queda del usuario autenticado', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    await create(ana, { title: 'Mío', userId: MISSING });
    expect((await list(ana)).data).toHaveLength(1);
    expect((await list(beto)).data).toHaveLength(0);
  });

  it.each([
    [{ title: '   ' }, 'El título es obligatorio.'],
    [{ title: 'x'.repeat(121) }, 'Máximo 120 caracteres.'],
    [{ title: 'x', date: '2026-02-30' }, 'Fecha inválida.'],
    [{ title: 'x', date: '2026-12-10', time: '24:00' }, 'Hora inválida (HH:MM).'],
    [
      { title: 'x', recurrence: 'daily' },
      'Un recordatorio que se repite necesita fecha de inicio.',
    ],
    [{ title: 'x', date: '2026-12-10', recurrence: 'weekly' }, 'Elegí al menos un día.'],
    [{ title: 'x', time: '10:00' }, 'Para elegir una hora, elegí también la fecha.'],
  ])('%j → 400 "%s" y no guarda nada', async (body, message) => {
    const auth = await session();
    expectError(await create(auth, body), 400, 'VALIDATION_ERROR', message);
    expect((await list(auth)).data).toEqual([]);
  });
});

describe('GET /reminders', () => {
  it('lista los del usuario, más viejos primero, con "hoy" en meta', async () => {
    const auth = await session();
    await create(auth, { title: 'Uno' });
    await create(auth, { title: 'Dos', date: '2026-12-20' });
    const body = await list(auth);
    expect(body.meta.today).toBe('2026-12-09');
    expect(body.data.map((r) => r.title)).toEqual(['Uno', 'Dos']);
  });

  it('no lista los de otros usuarios', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    await create(ana, { title: 'Privado' });
    expect((await list(beto)).data).toEqual([]);
  });

  it('incluye solo las marcas de 60 días atrás a 60 días adelante', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, { ...daily, date: '2026-09-01' }));
    await complete(auth, r.id, { date: '2026-12-09' });
    await complete(auth, r.id, { date: '2026-10-10' }); // 60 días atrás (borde)
    await complete(auth, r.id, { date: '2026-10-09' }); // 61 días atrás: fuera
    const [got] = (await list(auth)).data;
    expect(got!.completions).toEqual(['2026-10-10', '2026-12-09']);
  });

  it('"hoy" sigue la zona horaria del usuario, también en el borde de medianoche', async () => {
    const auth = await session();
    expect((await list(auth)).meta.today).toBe('2026-12-09');
    now = new Date('2026-12-10T03:30:00Z'); // 00:30 del 10/12 en Buenos Aires
    expect((await list(auth)).meta.today).toBe('2026-12-10');
    const res = await request(app).patch('/api/v1/users/me').set(auth).send({ timezone: 'UTC' });
    expect(res.status).toBe(200);
    now = new Date('2026-12-10T01:30:00Z');
    expect((await list(auth)).meta.today).toBe('2026-12-10');
  });
});

describe('PATCH /reminders/:id', () => {
  it('edita solo los campos enviados', async () => {
    const auth = await session();
    const r = reminderOf(
      await create(auth, { title: 'Médico', date: '2026-12-20', time: '10:00' }),
    );
    const res = await patch(auth, r.id, { title: 'Dentista', notes: 'Con seguro' });
    expect(res.status).toBe(200);
    expect(reminderOf(res)).toMatchObject({
      title: 'Dentista',
      notes: 'Con seguro',
      date: '2026-12-20',
      time: '10:00',
    });
  });

  it('se puede quitar la fecha (y la hora) de una nota que no se repite', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, { title: 'X', date: '2026-12-20', time: '10:00' }));
    expect(reminderOf(await patch(auth, r.id, { date: null, time: null }))).toMatchObject({
      date: null,
      time: null,
    });
  });

  it('cuerpo vacío o campo inválido → 400 sin cambios', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, { title: 'X' }));
    expectError(
      await patch(auth, r.id, {}),
      400,
      'VALIDATION_ERROR',
      'No hay cambios para guardar.',
    );
    expectError(await patch(auth, r.id, { title: '' }), 400, 'VALIDATION_ERROR');
    expect((await list(auth)).data[0]!.title).toBe('X');
  });

  it('pasar a recurrente exige fecha, validando el resultado completo', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, { title: 'X' }));
    expectError(
      await patch(auth, r.id, { recurrence: 'daily' }),
      400,
      'VALIDATION_ERROR',
      'Un recordatorio que se repite necesita fecha de inicio.',
    );
    expect(
      reminderOf(await patch(auth, r.id, { recurrence: 'daily', date: '2026-12-09' })),
    ).toMatchObject({
      recurrence: 'daily',
      date: '2026-12-09',
    });
  });

  it('quitar la fecha de uno que se repite → 400 y sigue igual', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, daily));
    expectError(await patch(auth, r.id, { date: null }), 400, 'VALIDATION_ERROR');
    expect((await list(auth)).data[0]!.date).toBe('2026-12-01');
  });

  it('pasar a semanal exige días; usa los que ya tenía si no los cambia', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, daily));
    expectError(
      await patch(auth, r.id, { recurrence: 'weekly' }),
      400,
      'VALIDATION_ERROR',
      'Elegí al menos un día.',
    );
    const w = reminderOf(await patch(auth, r.id, { recurrence: 'weekly', weekdays: [2] }));
    expect(w.weekdays).toEqual([2]);
    expect(reminderOf(await patch(auth, r.id, { title: 'Renombrado' })).weekdays).toEqual([2]);
  });

  it('pasar de semanal a otra recurrencia descarta los días', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, weekly));
    const res = reminderOf(await patch(auth, r.id, { recurrence: 'monthly' }));
    expect(res).toMatchObject({ recurrence: 'monthly', weekdays: null });
  });

  it('cambiar la recurrencia no borra las marcas ni el estado de hecho', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, daily));
    await complete(auth, r.id, { date: '2026-12-08' });
    const res = reminderOf(await patch(auth, r.id, { recurrence: 'monthly' }));
    expect(res.completions).toEqual(['2026-12-08']);

    const one = reminderOf(await create(auth, { title: 'Único', date: '2026-12-09' }));
    await complete(auth, one.id);
    const moved = reminderOf(await patch(auth, one.id, { date: '2026-12-30' }));
    expect(moved.doneAt).not.toBeNull();
  });

  it('quitar date: null mientras time sigue en DB → 400 sin cambios; pasar weekly → none limpia weekdays y conserva completions (TST-049)', async () => {
    const auth = await session();
    const timed = reminderOf(
      await create(auth, { title: 'Con hora', date: '2026-12-20', time: '10:00' }),
    );
    expectError(
      await patch(auth, timed.id, { date: null }),
      400,
      'VALIDATION_ERROR',
      'Para elegir una hora, elegí también la fecha.',
    );
    expect((await list(auth)).data.find((x) => x.id === timed.id)?.date).toBe('2026-12-20');

    const w = reminderOf(await create(auth, weekly));
    await complete(auth, w.id, { date: '2026-12-09' });
    const downgraded = reminderOf(await patch(auth, w.id, { recurrence: 'none' }));
    expect(downgraded).toMatchObject({
      recurrence: 'none',
      weekdays: null,
      completions: ['2026-12-09'],
    });
  });
});

describe('POST /reminders/:id/complete y DELETE /reminders/:id/complete', () => {
  it('único: lo marca hecho (con o sin fecha) y es idempotente', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, { title: 'Pagar', date: '2026-12-09' }));
    const first = await complete(auth, r.id);
    expect(first.status).toBe(200);
    const doneAt = reminderOf(first).doneAt;
    expect(doneAt).not.toBeNull();
    const second = await complete(auth, r.id, { date: '2026-12-09' });
    expect(reminderOf(second).doneAt).toBe(doneAt);
  });

  it('único: deshacer lo reabre y es idempotente', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, { title: 'Pagar' }));
    await complete(auth, r.id);
    const first = await undo(auth, r.id);
    expect(first.status).toBe(200);
    expect(reminderOf(first).doneAt).toBeNull();
    expect(reminderOf(await undo(auth, r.id)).doneAt).toBeNull();
  });

  it('recurrente: tacha una ocurrencia, dos veces es lo mismo, y deshacer la quita', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, daily));
    expect(reminderOf(await complete(auth, r.id, { date: '2026-12-09' })).completions).toEqual([
      '2026-12-09',
    ]);
    expect(reminderOf(await complete(auth, r.id, { date: '2026-12-09' })).completions).toEqual([
      '2026-12-09',
    ]);
    await complete(auth, r.id, { date: '2026-12-08' });
    const undone = await undo(auth, r.id, '?date=2026-12-09');
    expect(undone.status).toBe(200);
    expect(reminderOf(undone).completions).toEqual(['2026-12-08']);
    expect(reminderOf(await undo(auth, r.id, '?date=2026-12-09')).completions).toEqual([
      '2026-12-08',
    ]);
  });

  it('recurrente sin fecha → 400', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, daily));
    expectError(
      await complete(auth, r.id),
      400,
      'VALIDATION_ERROR',
      'Indicá la fecha de la ocurrencia.',
    );
    expectError(
      await undo(auth, r.id),
      400,
      'VALIDATION_ERROR',
      'Indicá la fecha de la ocurrencia.',
    );
  });

  it('una fecha que no es ocurrencia → 400 sin marcar nada', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, weekly)); // lunes y miércoles desde el 1/12
    // 2026-12-08 es martes; 2026-11-30 es anterior al inicio.
    for (const date of ['2026-12-08', '2026-11-30']) {
      expectError(
        await complete(auth, r.id, { date }),
        400,
        'VALIDATION_ERROR',
        'Esa fecha no es una ocurrencia de este recordatorio.',
      );
    }
    expect((await list(auth)).data[0]!.completions).toEqual([]);
  });

  it('una ocurrencia futura → 400; la de hoy según la zona horaria → 200', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, daily));
    expectError(
      await complete(auth, r.id, { date: '2026-12-10' }),
      400,
      'VALIDATION_ERROR',
      'No podés marcar un día que todavía no llegó.',
    );
    expect((await complete(auth, r.id, { date: '2026-12-09' })).status).toBe(200);
    now = new Date('2026-12-10T03:30:00Z'); // ya es 10/12 en Buenos Aires
    expect((await complete(auth, r.id, { date: '2026-12-10' })).status).toBe(200);
  });

  it('fecha mal formada → 400', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, daily));
    expectError(await complete(auth, r.id, { date: '2026-02-30' }), 400, 'VALIDATION_ERROR');
    expectError(await undo(auth, r.id, '?date=ayer'), 400, 'VALIDATION_ERROR');
  });

  it('dos POST /reminders/:id/complete simultáneos sobre la misma ocurrencia → ambos 200 sin 500 (TST-049)', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, daily));
    const [a, b] = await Promise.all([
      complete(auth, r.id, { date: '2026-12-09' }),
      complete(auth, r.id, { date: '2026-12-09' }),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect((await list(auth)).data[0]!.completions).toEqual(['2026-12-09']);
  });
});

describe('DELETE /reminders/:id', () => {
  it('borra físicamente y responde 204 sin cuerpo', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, { title: 'X' }));
    const res = await request(app).delete(`${BASE}/${r.id}`).set(auth);
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect((await list(auth)).data).toEqual([]);
    expect(await getDb().select().from(reminders)).toHaveLength(0);
  });

  it('se lleva las marcas de las ocurrencias', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, daily));
    await complete(auth, r.id, { date: '2026-12-09' });
    await complete(auth, r.id, { date: '2026-12-08' });
    expect(await getDb().select().from(reminderCompletions)).toHaveLength(2);
    await request(app).delete(`${BASE}/${r.id}`).set(auth);
    expect(await getDb().select().from(reminderCompletions)).toHaveLength(0);
  });

  it('borrar dos veces → el segundo es 404', async () => {
    const auth = await session();
    const r = reminderOf(await create(auth, { title: 'X' }));
    await request(app).delete(`${BASE}/${r.id}`).set(auth);
    expectError(await request(app).delete(`${BASE}/${r.id}`).set(auth), 404, 'NOT_FOUND');
  });
});

describe('recordatorio de otro usuario o inexistente → 404 (IDOR)', () => {
  it('cada ruta con :id responde 404 y no cambia el recordatorio de Ana', async () => {
    const ana = await session('ana@example.com');
    const beto = await session('beto@example.com');
    const r = reminderOf(await create(ana, { ...daily, notes: 'mío' }));
    await complete(ana, r.id, { date: '2026-12-08' });
    const before = (await list(ana)).data;

    for (const id of [r.id, MISSING]) {
      for (const res of [
        await patch(beto, id, { title: 'Hackeado' }),
        await request(app).delete(`${BASE}/${id}`).set(beto),
        await complete(beto, id, { date: '2026-12-09' }),
        await undo(beto, id, '?date=2026-12-08'),
      ]) {
        expectError(res, 404, 'NOT_FOUND', 'Recordatorio no encontrado.');
      }
    }
    expect((await list(ana)).data).toEqual(before);
  });

  it('un id que no es UUID → 400', async () => {
    const auth = await session();
    expectError(await patch(auth, 'no-es-uuid', { title: 'x' }), 400, 'VALIDATION_ERROR');
  });
});
