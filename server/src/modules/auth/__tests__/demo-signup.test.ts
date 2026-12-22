import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiErrorSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import {
  expenseCategories,
  habits,
  refreshTokens,
  reminders,
  transactions,
  userModules,
  users,
} from '../../../db/schema';
import { resetDb } from '../../../test/db';
import { purgeDemoAccountsJob } from '../demo.jobs';
import { seedDemoData } from '../demo-seed';

// El seeding real, salvo en el test que necesita frenarlo o hacerlo fallar.
vi.mock('../demo-seed', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../demo-seed')>();
  return { seedDemoData: vi.fn(actual.seedDemoData) };
});

const app = createApp();

beforeEach(async () => {
  await resetDb();
  vi.mocked(seedDemoData).mockReset();
});
afterAll(closeDb);

const createDemo = (target = app, body: object = {}) =>
  request(target).post('/api/v1/auth/demo').send(body);

async function failNextSeeding(): Promise<void> {
  const actual = await vi.importActual<typeof import('../demo-seed')>('../demo-seed');
  vi.mocked(seedDemoData).mockImplementationOnce(async (db, user, now) => {
    await actual.seedDemoData(db, user, now);
    throw new Error('seeding roto');
  });
}

const userCount = async () => (await getDb().select({ id: users.id }).from(users)).length;

describe('alta demo: el candado no cubre el seeding', () => {
  it('con una alta sembrando, otra se completa y el tope sigue exacto', async () => {
    const capped = createApp({ demoMaxActive: 2 });
    const actual = await vi.importActual<typeof import('../demo-seed')>('../demo-seed');
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let started!: () => void;
    const seeding = new Promise<void>((resolve) => (started = resolve));
    vi.mocked(seedDemoData).mockImplementationOnce(async (db, user, now) => {
      started();
      await gate;
      await actual.seedDemoData(db, user, now);
    });

    const first = createDemo(capped).then((res) => res);
    try {
      await seeding;
      const second = await createDemo(capped);
      expect(second.status).toBe(201);
      // La cuenta que todavía se está sembrando ya cuenta para el tope.
      const third = await createDemo(capped);
      expect(third.status).toBe(503);
    } finally {
      release();
    }
    expect((await first).status).toBe(201);
    expect(await userCount()).toBe(2);
  }, 20_000);

  it('si falla el seeding no queda nada de la cuenta ni cuenta para el tope', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const capped = createApp({ demoMaxActive: 1 });
    await failNextSeeding();

    const failed = await createDemo(capped);
    expect(failed.status).toBe(500);
    expect(apiErrorSchema.parse(failed.body).error.code).toBe('INTERNAL_ERROR');
    expect(failed.headers['set-cookie']).toBeUndefined();
    for (const table of [
      users,
      userModules,
      expenseCategories,
      transactions,
      habits,
      reminders,
      refreshTokens,
    ]) {
      expect(await getDb().select().from(table)).toHaveLength(0);
    }

    expect((await createDemo(capped)).status).toBe(201);
    vi.restoreAllMocks();
  });
});

describe('alta demo: intentos por IP', () => {
  it('un 503 por el tope global devuelve el intento', async () => {
    const capped = createApp({ demoMaxActive: 1 });
    expect((await createDemo(capped)).status).toBe(201);
    for (let i = 0; i < 6; i++) {
      const res = await createDemo(capped);
      expect(res.status).toBe(503);
    }
    // Solo el alta que salió bien gastó intento: quedan 4 de los 5 de la hora.
    for (let i = 0; i < 4; i++) expect((await createDemo()).status).toBe(201);
    expect((await createDemo()).status).toBe(429);
    expect(await userCount()).toBe(5);
  });

  it('un 400 o un fallo del seeding sí gastan el intento', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await createDemo(app, { timezone: 'Marte/Olimpo' })).status).toBe(400);
    await failNextSeeding();
    expect((await createDemo()).status).toBe(500);
    for (let i = 0; i < 3; i++) expect((await createDemo()).status).toBe(201);
    expect((await createDemo()).status).toBe(429);
    vi.restoreAllMocks();
  });
});

describe('purga por lotes', () => {
  it('borra 100 cuentas vencidas por tick, las más viejas primero', async () => {
    const now = new Date();
    // Se insertan de la más nueva a la más vieja: el orden de inserción no alcanza.
    await getDb()
      .insert(users)
      .values(
        Array.from({ length: 101 }, (_, i) => ({
          name: 'Cuenta demo',
          email: `demo-${i}@demo.invalid`,
          demoExpiresAt: new Date(now.getTime() - (i + 1) * 60_000),
        })),
      );

    await purgeDemoAccountsJob({ now });
    const left = await getDb().select({ email: users.email }).from(users);
    expect(left).toEqual([{ email: 'demo-0@demo.invalid' }]);

    await purgeDemoAccountsJob({ now });
    expect(await userCount()).toBe(0);
  });
});
