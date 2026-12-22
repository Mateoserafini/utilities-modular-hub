import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_REMINDER_CATEGORIES,
  apiErrorSchema,
  authResponseSchema,
  reminderCategoryListResponseSchema,
  reminderCategoryResponseSchema,
  reminderListResponseSchema,
  reminderResponseSchema,
} from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { reminderCategories, reminderCompletions, reminders } from '../../../db/schema';
import { register } from '../../../test/auth-helpers';
import { resetDb } from '../../../test/db';
import type { GoogleVerifier } from '../../auth/google-verifier';

const googleVerifier: GoogleVerifier = async () => ({
  googleId: 'g-nuevo',
  email: 'nuevo@example.com',
  name: 'Nuevo',
});
const app = createApp({ now: () => new Date('2026-12-10T01:30:00Z'), googleVerifier });
const CATS = '/api/v1/reminders/categories';
const REMINDERS = '/api/v1/reminders';
const MISSING = '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f';

beforeEach(resetDb);
afterAll(closeDb);

type Auth = Record<string, string>;

async function session(email = 'ana@example.com') {
  const { data } = authResponseSchema.parse((await register(app, { email })).body);
  return { auth: { Authorization: `Bearer ${data.accessToken}` } as Auth, userId: data.user.id };
}

const listCats = async (auth: Auth) =>
  reminderCategoryListResponseSchema.parse((await request(app).get(CATS).set(auth)).body).data;
const createCat = (auth: Auth, body: object) => request(app).post(CATS).set(auth).send(body);
const patchCat = (auth: Auth, id: string, body: object) =>
  request(app).patch(`${CATS}/${id}`).set(auth).send(body);
const removeCat = (auth: Auth, id: string) => request(app).delete(`${CATS}/${id}`).set(auth);
const createReminder = (auth: Auth, body: object) =>
  request(app).post(REMINDERS).set(auth).send(body);
const patchReminder = (auth: Auth, id: string, body: object) =>
  request(app).patch(`${REMINDERS}/${id}`).set(auth).send(body);
const reminderOf = (res: request.Response) => reminderResponseSchema.parse(res.body).data;
const catId = async (auth: Auth, name: string) =>
  (await listCats(auth)).find((c) => c.name === name)!.id;

function expectError(res: request.Response, status: number, code: string, message?: string) {
  expect(res.status).toBe(status);
  const { error } = apiErrorSchema.parse(res.body);
  expect(error.code).toBe(code);
  if (message) expect(error.message).toBe(message);
}

describe('sin sesión', () => {
  it('todos los endpoints de categorías → 401 UNAUTHORIZED', async () => {
    for (const res of [
      await request(app).get(CATS),
      await request(app).post(CATS).send({ name: 'x', color: '#aa33cc' }),
      await request(app).patch(`${CATS}/${MISSING}`).send({ name: 'x' }),
      await request(app).delete(`${CATS}/${MISSING}`),
    ]) {
      expectError(res, 401, 'UNAUTHORIZED');
    }
  });
});

describe('categorías iniciales', () => {
  it('el registro siembra las 5 con sus colores, ordenadas por nombre', async () => {
    const { auth } = await session();
    const cats = await listCats(auth);
    expect(cats.map(({ name, color }) => ({ name, color }))).toEqual(
      [...DEFAULT_REMINDER_CATEGORIES].sort((a, b) => a.name.localeCompare(b.name, 'es')),
    );
    expect(Object.keys(cats[0]!).sort()).toEqual(['color', 'id', 'name']);
  });

  it('Google siembra las 5 al crear el usuario', async () => {
    const res = await request(app).post('/api/v1/auth/google').send({ idToken: 'x' });
    expect(res.status).toBe(201);
    const { data } = authResponseSchema.parse(res.body);
    const rows = await getDb()
      .select()
      .from(reminderCategories)
      .where(eq(reminderCategories.userId, data.user.id));
    expect(rows.map(({ name, color }) => ({ name, color }))).toEqual(
      expect.arrayContaining([...DEFAULT_REMINDER_CATEGORIES]),
    );
    expect(rows).toHaveLength(5);
  });

  it('un segundo login de Google no las vuelve a crear', async () => {
    await request(app).post('/api/v1/auth/google').send({ idToken: 'x' });
    const res = await request(app).post('/api/v1/auth/google').send({ idToken: 'x' });
    expect(res.status).toBe(200);
    expect(await getDb().select().from(reminderCategories)).toHaveLength(5);
  });
});

describe('POST /reminders/categories', () => {
  it('crea (201), recorta el nombre y normaliza el color', async () => {
    const { auth } = await session();
    const res = await createCat(auth, { name: '  Viajes ', color: '#AA33CC' });
    expect(res.status).toBe(201);
    expect(reminderCategoryResponseSchema.parse(res.body).data).toMatchObject({
      name: 'Viajes',
      color: '#aa33cc',
    });
    expect(await listCats(auth)).toHaveLength(6);
  });

  it('valida: nombre vacío, de más de 40, color inválido, sin campos → 400', async () => {
    const { auth, userId } = await session();
    for (const body of [
      { name: '  ', color: '#aa33cc' },
      { name: 'x'.repeat(41), color: '#aa33cc' },
      { name: 'Ok', color: 'rojo' },
      { name: 'Ok' },
      {},
    ]) {
      expectError(await createCat(auth, body), 400, 'VALIDATION_ERROR');
    }
    expect(
      await getDb().select().from(reminderCategories).where(eq(reminderCategories.userId, userId)),
    ).toHaveLength(5);
  });

  it('nombre repetido sin distinguir mayúsculas → 409 y no crea nada', async () => {
    const { auth } = await session();
    expectError(
      await createCat(auth, { name: 'sALUD', color: '#aa33cc' }),
      409,
      'CONFLICT',
      'Ya tenés una categoría con ese nombre.',
    );
    expect(await listCats(auth)).toHaveLength(5);
  });

  it('otro usuario puede usar el mismo nombre', async () => {
    const a = await session('ana@example.com');
    const b = await session('beto@example.com');
    expect((await createCat(a.auth, { name: 'Viajes', color: '#aa33cc' })).status).toBe(201);
    expect((await createCat(b.auth, { name: 'Viajes', color: '#aa33cc' })).status).toBe(201);
  });
});

describe('PATCH /reminders/categories/:id', () => {
  it('edita nombre y color', async () => {
    const { auth } = await session();
    const id = await catId(auth, 'Casa');
    const res = await patchCat(auth, id, { name: 'Hogar', color: '#4F7A1F' });
    expect(res.status).toBe(200);
    expect(reminderCategoryResponseSchema.parse(res.body).data).toEqual({
      id,
      name: 'Hogar',
      color: '#4f7a1f',
    });
  });

  it('solo el color o solo el nombre conserva el otro campo', async () => {
    const { auth } = await session();
    const id = await catId(auth, 'Casa');
    expect(
      reminderCategoryResponseSchema.parse((await patchCat(auth, id, { color: '#4f7a1f' })).body)
        .data,
    ).toMatchObject({ name: 'Casa', color: '#4f7a1f' });
    expect(
      reminderCategoryResponseSchema.parse((await patchCat(auth, id, { name: 'Hogar' })).body).data,
    ).toMatchObject({ name: 'Hogar', color: '#4f7a1f' });
  });

  it('renombrar a su propio nombre con otras mayúsculas funciona', async () => {
    const { auth } = await session();
    const id = await catId(auth, 'Salud');
    const res = await patchCat(auth, id, { name: 'SALUD' });
    expect(res.status).toBe(200);
    expect(reminderCategoryResponseSchema.parse(res.body).data.name).toBe('SALUD');
  });

  it('renombrar al nombre de otra (sin distinguir mayúsculas) → 409 y no cambia', async () => {
    const { auth } = await session();
    const id = await catId(auth, 'Salud');
    expectError(
      await patchCat(auth, id, { name: 'trabajo' }),
      409,
      'CONFLICT',
      'Ya tenés una categoría con ese nombre.',
    );
    expect((await listCats(auth)).find((c) => c.id === id)!.name).toBe('Salud');
  });

  it('valida el cuerpo y el id', async () => {
    const { auth } = await session();
    const id = await catId(auth, 'Salud');
    expectError(await patchCat(auth, id, {}), 400, 'VALIDATION_ERROR');
    expectError(await patchCat(auth, id, { name: '' }), 400, 'VALIDATION_ERROR');
    expectError(await patchCat(auth, id, { color: 'x' }), 400, 'VALIDATION_ERROR');
    expectError(await patchCat(auth, 'no-uuid', { name: 'x' }), 400, 'VALIDATION_ERROR');
  });

  it('inexistente → 404 "Categoría no encontrada."', async () => {
    const { auth } = await session();
    expectError(
      await patchCat(auth, MISSING, { name: 'x' }),
      404,
      'NOT_FOUND',
      'Categoría no encontrada.',
    );
  });

  it('ajena → 404 y la categoría no cambia', async () => {
    const a = await session('ana@example.com');
    const b = await session('beto@example.com');
    const id = await catId(a.auth, 'Salud');
    expectError(
      await patchCat(b.auth, id, { name: 'Robada', color: '#aa33cc' }),
      404,
      'NOT_FOUND',
      'Categoría no encontrada.',
    );
    expect((await listCats(a.auth)).find((c) => c.id === id)).toEqual({
      id,
      name: 'Salud',
      color: '#c24136',
    });
  });

  it('ignora un userId del body', async () => {
    const a = await session('ana@example.com');
    const b = await session('beto@example.com');
    const id = await catId(a.auth, 'Salud');
    await patchCat(a.auth, id, { name: 'Salud 2', userId: b.userId });
    const [row] = await getDb()
      .select()
      .from(reminderCategories)
      .where(eq(reminderCategories.id, id));
    expect(row!.userId).toBe(a.userId);
  });
});

describe('DELETE /reminders/categories/:id', () => {
  it('borra (204) y deja el recordatorio y sus marcas sin categoría', async () => {
    const { auth } = await session();
    const id = await catId(auth, 'Salud');
    const created = reminderOf(
      await createReminder(auth, {
        title: 'Pastilla',
        date: '2026-12-01',
        recurrence: 'daily',
        categoryId: id,
      }),
    );
    expect(created.categoryId).toBe(id);
    await request(app)
      .post(`${REMINDERS}/${created.id}/complete`)
      .set(auth)
      .send({ date: '2026-12-09' });

    const res = await removeCat(auth, id);
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(await listCats(auth)).toHaveLength(4);

    const { data } = reminderListResponseSchema.parse(
      (await request(app).get(REMINDERS).set(auth)).body,
    );
    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({
      id: created.id,
      categoryId: null,
      completions: ['2026-12-09'],
    });
    expect(
      await getDb()
        .select()
        .from(reminderCompletions)
        .where(eq(reminderCompletions.reminderId, created.id)),
    ).toHaveLength(1);
  });

  it('inexistente → 404', async () => {
    const { auth } = await session();
    expectError(await removeCat(auth, MISSING), 404, 'NOT_FOUND', 'Categoría no encontrada.');
  });

  it('ajena → 404 y no se borra ni se toca el recordatorio de su dueño', async () => {
    const a = await session('ana@example.com');
    const b = await session('beto@example.com');
    const id = await catId(a.auth, 'Salud');
    const r = reminderOf(await createReminder(a.auth, { title: 'x', categoryId: id }));
    expectError(await removeCat(b.auth, id), 404, 'NOT_FOUND', 'Categoría no encontrada.');
    expect(await listCats(a.auth)).toHaveLength(5);
    const [row] = await getDb().select().from(reminders).where(eq(reminders.id, r.id));
    expect(row!.categoryId).toBe(id);
  });

  it('una categoría borrada no vuelve al listar', async () => {
    const { auth } = await session();
    await removeCat(auth, await catId(auth, 'Casa'));
    expect((await listCats(auth)).map((c) => c.name)).not.toContain('Casa');
  });
});

describe('categoryId en recordatorios', () => {
  const BAD = 'Elegí una categoría válida.';

  it('sin categoryId queda null; con uno propio lo guarda y lo devuelve', async () => {
    const { auth } = await session();
    expect(reminderOf(await createReminder(auth, { title: 'a' })).categoryId).toBeNull();
    const id = await catId(auth, 'Pagos');
    const res = await createReminder(auth, { title: 'b', categoryId: id });
    expect(res.status).toBe(201);
    expect(reminderOf(res).categoryId).toBe(id);
    expect(
      reminderOf(await createReminder(auth, { title: 'c', categoryId: null })).categoryId,
    ).toBeNull();
  });

  it('ajena o inexistente al crear → 400 con el mensaje y no crea nada', async () => {
    const a = await session('ana@example.com');
    const b = await session('beto@example.com');
    const foreign = await catId(a.auth, 'Salud');
    expectError(
      await createReminder(b.auth, { title: 'x', categoryId: foreign }),
      400,
      'VALIDATION_ERROR',
      BAD,
    );
    expectError(
      await createReminder(b.auth, { title: 'x', categoryId: MISSING }),
      400,
      'VALIDATION_ERROR',
      BAD,
    );
    expect(await getDb().select().from(reminders)).toHaveLength(0);
  });

  it('PATCH: cambia, omitida conserva, null quita', async () => {
    const { auth } = await session();
    const salud = await catId(auth, 'Salud');
    const casa = await catId(auth, 'Casa');
    const r = reminderOf(await createReminder(auth, { title: 'x', categoryId: salud }));
    expect(reminderOf(await patchReminder(auth, r.id, { title: 'y' })).categoryId).toBe(salud);
    expect(reminderOf(await patchReminder(auth, r.id, { categoryId: casa })).categoryId).toBe(casa);
    const cleared = reminderOf(await patchReminder(auth, r.id, { categoryId: null }));
    expect(cleared.categoryId).toBeNull();
    expect(cleared.title).toBe('y');
  });

  it('PATCH con categoría ajena o inexistente → 400 y el recordatorio no cambia', async () => {
    const a = await session('ana@example.com');
    const b = await session('beto@example.com');
    const mine = await catId(b.auth, 'Casa');
    const foreign = await catId(a.auth, 'Salud');
    const r = reminderOf(await createReminder(b.auth, { title: 'x', categoryId: mine }));
    expectError(
      await patchReminder(b.auth, r.id, { title: 'z', categoryId: foreign }),
      400,
      'VALIDATION_ERROR',
      BAD,
    );
    expectError(
      await patchReminder(b.auth, r.id, { categoryId: MISSING }),
      400,
      'VALIDATION_ERROR',
      BAD,
    );
    const [row] = await getDb().select().from(reminders).where(eq(reminders.id, r.id));
    expect(row).toMatchObject({ title: 'x', categoryId: mine });
  });

  it('categoryId con formato inválido → 400', async () => {
    const { auth } = await session();
    expectError(
      await createReminder(auth, { title: 'x', categoryId: 'nope' }),
      400,
      'VALIDATION_ERROR',
    );
  });

  it('el listado, complete y undo incluyen categoryId', async () => {
    const { auth } = await session();
    const id = await catId(auth, 'Trabajo');
    const r = reminderOf(
      await createReminder(auth, { title: 'x', date: '2026-12-09', categoryId: id }),
    );
    const listed = reminderListResponseSchema.parse(
      (await request(app).get(REMINDERS).set(auth)).body,
    );
    expect(listed.data[0]!.categoryId).toBe(id);
    const done = await request(app).post(`${REMINDERS}/${r.id}/complete`).set(auth).send({});
    expect(reminderOf(done).categoryId).toBe(id);
    const undone = await request(app).delete(`${REMINDERS}/${r.id}/complete`).set(auth);
    expect(reminderOf(undone).categoryId).toBe(id);
  });

  it('/categories no se confunde con /:id', async () => {
    const { auth } = await session();
    const res = await request(app).get(CATS).set(auth);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
  });
});
