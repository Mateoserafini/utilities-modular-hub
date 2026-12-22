import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_REMINDER_CATEGORIES,
  authResponseSchema,
  reminderCategoryListResponseSchema,
  reminderListResponseSchema,
} from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { reminderCategories } from '../../../db/schema';
import { resetDb } from '../../../test/db';
import { purgeDemoAccountsJob } from '../demo.jobs';

let now = new Date();
const app = createApp({ now: () => now });

beforeEach(async () => {
  await resetDb();
  now = new Date();
});
afterAll(closeDb);

async function demo() {
  const res = await request(app).post('/api/v1/auth/demo').send({});
  expect(res.status).toBe(201);
  const { data } = authResponseSchema.parse(res.body);
  return { user: data.user, auth: { Authorization: `Bearer ${data.accessToken}` } };
}

describe('cuenta demo y categorías de recordatorios', () => {
  it('trae las 5 iniciales', async () => {
    const { auth } = await demo();
    const cats = reminderCategoryListResponseSchema.parse(
      (await request(app).get('/api/v1/reminders/categories').set(auth)).body,
    ).data;
    expect(cats.map(({ name, color }) => ({ name, color }))).toEqual(
      expect.arrayContaining([...DEFAULT_REMINDER_CATEGORIES]),
    );
    expect(cats).toHaveLength(5);
  });

  it('los recordatorios de muestra traen la categoría que les corresponde', async () => {
    const { auth } = await demo();
    const cats = reminderCategoryListResponseSchema.parse(
      (await request(app).get('/api/v1/reminders/categories').set(auth)).body,
    ).data;
    const nameOf = (id: string | null | undefined) => cats.find((c) => c.id === id)?.name ?? null;
    const { data } = reminderListResponseSchema.parse(
      (await request(app).get('/api/v1/reminders').set(auth)).body,
    );
    const byTitle = Object.fromEntries(data.map((r) => [r.title, nameOf(r.categoryId)]));
    expect(byTitle).toEqual({
      'Llamar al médico': 'Salud',
      'Reunión con el equipo': 'Trabajo',
      'Pagar la luz': 'Pagos',
      'Comprar yerba': 'Casa',
    });
  });

  it('el borrado de una demo vencida no deja categorías', async () => {
    const { user } = await demo();
    const rows = () => getDb().select().from(reminderCategories);
    expect(await rows()).toHaveLength(5);
    await purgeDemoAccountsJob({ now: new Date(new Date(user.demoExpiresAt!).getTime() + 1000) });
    expect(
      await getDb().select().from(reminderCategories).where(eq(reminderCategories.userId, user.id)),
    ).toHaveLength(0);
    expect(await rows()).toHaveLength(0);
  });
});
