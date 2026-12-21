import { eq, sql } from 'drizzle-orm';
import { decodeJwt } from 'jose';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addDays,
  apiErrorSchema,
  authResponseSchema,
  habitListResponseSchema,
  reminderListResponseSchema,
  todayInTimeZone,
  transactionListResponseSchema,
} from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { users } from '../../../db/schema';
import { cookieValue, refreshCookieFrom, register } from '../../../test/auth-helpers';
import { resetDb } from '../../../test/db';
import type { RateFetcher } from '../../exchange-rates/dolar-api';
import type { PushSender } from '../../notifications/push-sender';
import { tickJobs } from '../../notifications/notifications.service';
import type { AvatarUploader } from '../../users/avatar-uploader';
import { purgeDemoAccountsJob } from '../demo.jobs';
import type { Mailer } from '../mailer';

const DAY_MS = 24 * 60 * 60 * 1000;
const BA = 'America/Argentina/Buenos_Aires';
const VALID_PUSH_KEYS = { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) };

const rateFetcher = vi.fn<RateFetcher>(async () => {
  throw new Error('la demo no debe consultar DolarApi');
});
const uploader = vi.fn<AvatarUploader>(async () => 'https://res.cloudinary.com/demo/x.jpg');
const mail = vi.fn<Mailer>(async () => {});
const send = vi.fn<PushSender['send']>(async () => {});
const sender: PushSender = { publicKey: 'BPublicKeyForTests', send };

let now = new Date();
const app = createApp({
  now: () => now,
  rateFetcher,
  avatarUploader: uploader,
  pushSender: sender,
  mailer: mail,
});

beforeEach(async () => {
  await resetDb();
  now = new Date();
  rateFetcher.mockClear();
  uploader.mockClear();
  send.mockClear();
  mail.mockClear();
});
afterAll(closeDb);

const createDemo = (body?: object, target = app) =>
  request(target)
    .post('/api/v1/auth/demo')
    .send(body ?? {});

async function demoSession(body?: object, target = app) {
  const res = await createDemo(body, target);
  expect(res.status).toBe(201);
  const { data } = authResponseSchema.parse(res.body);
  return {
    res,
    user: data.user,
    auth: { Authorization: `Bearer ${data.accessToken}` },
    accessToken: data.accessToken,
    refreshToken: cookieValue(refreshCookieFrom(res)!),
  };
}

async function userRowCount(): Promise<number> {
  const rows = await getDb().select({ id: users.id }).from(users);
  return rows.length;
}

describe('POST /api/v1/auth/demo', () => {
  it('crea una cuenta demo verificada, sin contraseña, con sesión y vencimiento a 24 h', async () => {
    const { res, user, accessToken } = await demoSession();
    expect(user.demoExpiresAt).toBe(new Date(now.getTime() + DAY_MS).toISOString());
    expect(user.emailVerified).toBe(true);
    expect(user.email).toMatch(/^demo-[0-9a-f-]{36}@demo\.invalid$/);
    expect(user.timezone).toBe(BA);
    expect(user.baseCurrency).toBe('ARS');
    expect(refreshCookieFrom(res)).toMatch(/HttpOnly/i);
    expect(res.body.data.user).not.toHaveProperty('passwordHash');

    const [row] = await getDb().select().from(users).where(eq(users.id, user.id));
    expect(row?.passwordHash).toBeNull();
    expect(row?.googleId).toBeNull();

    // La sesión sirve: el Hub la acepta.
    const me = await request(app)
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.demoExpiresAt).toBe(user.demoExpiresAt);
    expect(me.body.data.modules).toHaveLength(5);
  });

  it('cada pedido crea un usuario nuevo y un usuario real no tiene demoExpiresAt', async () => {
    const a = await demoSession();
    const b = await demoSession();
    expect(a.user.id).not.toBe(b.user.id);
    expect(a.user.email).not.toBe(b.user.email);
    const real = authResponseSchema.parse((await register(app)).body).data.user;
    expect(real).not.toHaveProperty('demoExpiresAt');
    expect(await userRowCount()).toBe(3);
  });

  it('no se puede iniciar sesión con el email sintético', async () => {
    const { user } = await demoSession();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: 'cualquiera123' });
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
  });

  it('usa la zona horaria pedida, y Buenos Aires por defecto', async () => {
    const tokyo = await demoSession({ timezone: 'Asia/Tokyo' });
    expect(tokyo.user.timezone).toBe('Asia/Tokyo');
    const list = reminderListResponseSchema.parse(
      (await request(app).get('/api/v1/reminders').set(tokyo.auth)).body,
    );
    expect(list.meta.today).toBe(todayInTimeZone('Asia/Tokyo', now));
    const today = list.meta.today;
    const doctor = list.data.find((r) => r.title === 'Llamar al médico');
    expect(doctor?.date).toBe(today);
  });

  it('una zona horaria inválida → 400 y no crea nada', async () => {
    const res = await createDemo({ timezone: 'Marte/Olimpo' });
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    expect(await userRowCount()).toBe(0);
  });

  it('el access y el refresh token no sobrepasan el vencimiento', async () => {
    // Reloj 23 h 50 min atrás: la demo vence en 10 minutos, antes que los 15 min del access token.
    now = new Date(Date.now() - DAY_MS + 10 * 60_000);
    const { user, accessToken, refreshToken } = await demoSession();
    const expiresAtMs = new Date(user.demoExpiresAt!).getTime();
    for (const token of [accessToken, refreshToken]) {
      const exp = decodeJwt(token).exp!;
      expect(exp * 1000).toBeLessThanOrEqual(expiresAtMs);
      expect(exp * 1000).toBeGreaterThan(expiresAtMs - 2000);
    }
  });

  it('con tiempo de sobra el access token dura lo normal', async () => {
    const { accessToken } = await demoSession();
    const claims = decodeJwt(accessToken);
    expect(claims.exp! - claims.iat!).toBe(15 * 60);
  });
});

describe('datos de muestra', () => {
  it('gastos: ARS, un USD con tasa fija guardada y un ingreso este mes', async () => {
    const { auth } = await demoSession();
    const today = todayInTimeZone(BA, now);
    const months = [...new Set([today.slice(0, 7), addDays(today, -3).slice(0, 7)])];
    const rows = [];
    for (const month of months) {
      const res = await request(app)
        .get('/api/v1/expenses/transactions')
        .query({ month })
        .set(auth);
      expect(res.status).toBe(200);
      rows.push(...transactionListResponseSchema.parse(res.body).data);
    }
    const expenses = rows.filter((t) => t.type === 'expense');
    expect(expenses.filter((t) => t.currency === 'ARS').length).toBeGreaterThanOrEqual(3);
    const usd = expenses.filter((t) => t.currency === 'USD');
    expect(usd).toHaveLength(1);
    expect(usd[0]).toMatchObject({
      amount: '20.00',
      baseCurrency: 'ARS',
      exchangeRate: '1450.0000',
      baseAmount: '29000.00',
    });
    const income = rows.filter((t) => t.type === 'income');
    expect(income).toHaveLength(1);
    expect(income[0]!.occurredAt.slice(0, 7)).toBe(today.slice(0, 7));
    expect(income[0]!.currency).toBe('ARS');
    expect(rateFetcher).not.toHaveBeenCalled();
  });

  it('hábitos: 3 con check-ins pasados que dan racha', async () => {
    const { auth } = await demoSession();
    const res = await request(app).get('/api/v1/habits').set(auth);
    expect(res.status).toBe(200);
    const { data, meta } = habitListResponseSchema.parse(res.body);
    expect(meta.date).toBe(todayInTimeZone(BA, now));
    expect(data).toHaveLength(3);
    const water = data.find((h) => h.name === 'Tomar agua');
    expect(water).toMatchObject({ doneToday: true, currentStreak: 5 });
    expect(data.find((h) => h.name === 'Leer 20 minutos')?.currentStreak).toBe(3);
  });

  it('recordatorios: hoy, próximos, uno con hora y una nota suelta', async () => {
    const { auth } = await demoSession();
    const res = await request(app).get('/api/v1/reminders').set(auth);
    const { data, meta } = reminderListResponseSchema.parse(res.body);
    const byTitle = (title: string) => data.find((r) => r.title === title);
    expect(byTitle('Llamar al médico')).toMatchObject({ date: meta.today, time: null });
    expect(byTitle('Reunión con el equipo')).toMatchObject({
      date: addDays(meta.today, 1),
      time: '10:00',
      notifyBeforeMinutes: 15,
    });
    expect(byTitle('Pagar la luz')?.date).toBe(addDays(meta.today, 3));
    expect(byTitle('Comprar yerba')?.date).toBeNull();
    expect(data).toHaveLength(4);
  });

  it('cada cuenta demo ve solo sus datos', async () => {
    const a = await demoSession();
    const b = await demoSession();
    const list = async (auth: Record<string, string>) =>
      habitListResponseSchema.parse((await request(app).get('/api/v1/habits').set(auth)).body).data;
    expect((await list(a.auth)).map((h) => h.id)).not.toEqual(
      expect.arrayContaining((await list(b.auth)).map((h) => h.id)),
    );
  });
});

describe('la sesión termina en el vencimiento', () => {
  it('refresh antes del vencimiento sigue la sesión acotada; después → 401', async () => {
    const { user, refreshToken } = await demoSession();
    const refresh = (token: string) =>
      request(app).post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${token}`);

    now = new Date(now.getTime() + 60 * 60_000);
    const ok = await refresh(refreshToken);
    expect(ok.status).toBe(200);
    const next = authResponseSchema.parse(ok.body).data;
    expect(next.user.demoExpiresAt).toBe(user.demoExpiresAt);
    expect(decodeJwt(cookieValue(refreshCookieFrom(ok)!)).exp! * 1000).toBeLessThanOrEqual(
      new Date(user.demoExpiresAt!).getTime(),
    );

    now = new Date(new Date(user.demoExpiresAt!).getTime() + 60_000);
    const expired = await refresh(cookieValue(refreshCookieFrom(ok)!));
    expect(expired.status).toBe(401);
    expect(apiErrorSchema.parse(expired.body).error.code).toBe('UNAUTHORIZED');
  });
});

describe('restricciones de una cuenta demo (403 DEMO_ACCOUNT)', () => {
  const MESSAGE = 'Esta función no está disponible en la cuenta demo. Creá una cuenta para usarla.';
  const expectDemoForbidden = (res: request.Response) => {
    expect(res.status).toBe(403);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject({
      code: 'DEMO_ACCOUNT',
      message: MESSAGE,
    });
  };

  it('subir avatar', async () => {
    const { auth, user } = await demoSession();
    const png = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(64),
    ]);
    const res = await request(app)
      .post('/api/v1/users/me/avatar')
      .set(auth)
      .attach('avatar', png, { filename: 'yo.png', contentType: 'image/png' });
    expectDemoForbidden(res);
    expect(uploader).not.toHaveBeenCalled();
    const [row] = await getDb().select().from(users).where(eq(users.id, user.id));
    expect(row?.avatarUrl).toBeNull();
  });

  it('reenviar la verificación', async () => {
    const { auth } = await demoSession();
    expectDemoForbidden(await request(app).post('/api/v1/auth/resend-verification').set(auth));
    expect(mail).not.toHaveBeenCalled();
  });

  it('recuperar la contraseña con su email', async () => {
    const { user } = await demoSession();
    expectDemoForbidden(
      await request(app).post('/api/v1/auth/forgot-password').send({ email: user.email }),
    );
    expect(mail).not.toHaveBeenCalled();
  });

  it('un usuario real conserva su comportamiento (avatar, reenvío y recuperación)', async () => {
    const real = authResponseSchema.parse((await register(app)).body).data;
    const auth = { Authorization: `Bearer ${real.accessToken}` };
    const resend = await request(app).post('/api/v1/auth/resend-verification').set(auth);
    // El mail del registro dejó al reenvío en espera de 60 s: 429, nunca 403 DEMO_ACCOUNT.
    expect(resend.status).toBe(429);
    mail.mockClear();
    const forgot = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: real.user.email });
    expect(forgot.status).toBe(202);
    expect(mail).toHaveBeenCalledTimes(1);
  });

  it('las notificaciones push y preferencias siguen permitidas (TST-050)', async () => {
    const { auth } = await demoSession();
    const res = await request(app)
      .post('/api/v1/notifications/subscriptions')
      .set(auth)
      .send({
        endpoint: 'https://fcm.googleapis.com/send/demo-device',
        keys: VALID_PUSH_KEYS,
      });
    expect(res.status).toBe(201);
    expect((await request(app).get('/api/v1/notifications/preferences').set(auth)).status).toBe(200);
    expect(
      (
        await request(app)
          .patch('/api/v1/notifications/preferences')
          .set(auth)
          .send({ expensesNudgeEnabled: true })
      ).status,
    ).toBe(200);
    expect((await request(app).post('/api/v1/notifications/test').set(auth)).status).toBe(200);
  });

  it('recuperar contraseña con email demo en mayúsculas también responde 403 DEMO_ACCOUNT y POST /demo descarta campos extra', async () => {
    const { user } = await demoSession({
      timezone: 'UTC',
      role: 'admin',
      demoExpiresAt: '2099-01-01T00:00:00Z',
    });
    expect(user.timezone).toBe('UTC');
    expect(user.demoExpiresAt).toBe(new Date(now.getTime() + DAY_MS).toISOString());
    expectDemoForbidden(
      await request(app).post('/api/v1/auth/forgot-password').send({ email: user.email.toUpperCase() }),
    );
  });
});

describe('purgeDemoAccountsJob', () => {
  /** Tablas con una columna que referencia a `users`, leídas del catálogo de Postgres. */
  async function tablesReferencingUsers(): Promise<{ table: string; column: string }[]> {
    const result = await getDb().execute<{ table: string; column: string }>(sql`
      select c.conrelid::regclass::text as "table", a.attname as "column"
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
      where c.contype = 'f' and c.confrelid = 'public.users'::regclass
    `);
    return result.rows;
  }

  async function rowsOf(userId: string): Promise<Record<string, number>> {
    const counts: Record<string, number> = {};
    for (const { table, column } of await tablesReferencingUsers()) {
      const res = await getDb().execute<{ n: string }>(
        sql`select count(*) as n from ${sql.identifier(table)} where ${sql.identifier(column)} = ${userId}`,
      );
      counts[table] = Number(res.rows[0]!.n);
    }
    return counts;
  }

  async function totalRows(table: string): Promise<number> {
    const res = await getDb().execute<{ n: string }>(
      sql`select count(*) as n from ${sql.identifier(table)}`,
    );
    return Number(res.rows[0]!.n);
  }

  it('borra la demo vencida con todas sus filas (cero filas que referencien al usuario)', async () => {
    const { user, auth } = await demoSession();
    await request(app)
      .post('/api/v1/notifications/subscriptions')
      .set(auth)
      .send({
        endpoint: 'https://fcm.googleapis.com/send/demo-device',
        keys: VALID_PUSH_KEYS,
      });
    await request(app)
      .patch('/api/v1/notifications/preferences')
      .set(auth)
      .send({ expensesNudgeEnabled: true });
    const habits = habitListResponseSchema.parse(
      (await request(app).get('/api/v1/habits').set(auth)).body,
    ).data;
    const reminders = reminderListResponseSchema.parse(
      (await request(app).get('/api/v1/reminders').set(auth)).body,
    ).data;
    const daily = reminders.find((r) => r.title === 'Llamar al médico')!;
    await request(app).post(`/api/v1/reminders/${daily.id}/complete`).set(auth).send({});
    expect(habits).toHaveLength(3);

    const before = await rowsOf(user.id);
    const tables = Object.keys(before);
    expect(tables.length).toBeGreaterThanOrEqual(12);
    for (const table of [
      'refresh_tokens',
      'user_modules',
      'expense_categories',
      'transactions',
      'habits',
      'habit_logs',
      'reminders',
      'push_subscriptions',
      'notification_preferences',
    ]) {
      expect(before[table], table).toBeGreaterThan(0);
    }

    await purgeDemoAccountsJob({ now: new Date(new Date(user.demoExpiresAt!).getTime() + 1000) });

    expect(await userRowCount()).toBe(0);
    const after = await rowsOf(user.id);
    for (const table of tables) expect(after[table], table).toBe(0);
    expect(await totalRows('reminder_completions')).toBe(0);
  });

  it('deja a los usuarios reales y a las demo vigentes', async () => {
    const real = authResponseSchema.parse((await register(app)).body).data.user;
    const old = await demoSession();
    now = new Date(now.getTime() + 10 * 60 * 60_000);
    const fresh = await demoSession();

    const purgeAt = new Date(new Date(old.user.demoExpiresAt!).getTime() + 60_000);
    await purgeDemoAccountsJob({ now: purgeAt });

    const remaining = (await getDb().select({ id: users.id }).from(users)).map((u) => u.id).sort();
    expect(remaining).toEqual([real.id, fresh.user.id].sort());
    expect((await rowsOf(fresh.user.id))['transactions']).toBeGreaterThan(0);
  });

  it('en el instante exacto del vencimiento ya se borra', async () => {
    const { user } = await demoSession();
    await purgeDemoAccountsJob({ now: new Date(user.demoExpiresAt!) });
    expect(await userRowCount()).toBe(0);
  });

  it('está registrada entre las tareas del tick', () => {
    expect(tickJobs).toContain(purgeDemoAccountsJob);
  });

  it('demo purgada o vencida con JWT vigente → 401 UNAUTHORIZED en rutas privadas, nunca 500 ni 200 (MED-01, TST-035)', async () => {
    const { user, auth } = await demoSession();
    // Caso 1: expirada antes de la purga (demo_expires_at en el pasado con JWT aún vigente).
    await getDb()
      .update(users)
      .set({ demoExpiresAt: new Date(Date.now() - 1_000) })
      .where(eq(users.id, user.id));
    expect((await request(app).get('/api/v1/users/me').set(auth)).status).toBe(401);

    // Caso 2: purgada de la base con el mismo accessToken aún sin vencer.
    await purgeDemoAccountsJob({ now: new Date(Date.now() + 1_000) });
    const probes = [
      request(app).get('/api/v1/users/me').set(auth),
      request(app)
        .post('/api/v1/expenses/categories')
        .set(auth)
        .send({ name: 'Extra', type: 'expense', icon: 'tag', color: '#c24136' }),
      request(app)
        .post('/api/v1/expenses/transactions')
        .set(auth)
        .send({
          type: 'expense',
          amount: '10',
          categoryId: '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f',
        }),
      request(app).post('/api/v1/habits').set(auth).send({ name: 'Leer' }),
      request(app).post('/api/v1/reminders').set(auth).send({ title: 'Test' }),
      request(app)
        .patch('/api/v1/notifications/preferences')
        .set(auth)
        .send({ enabled: false }),
    ];
    for (const pending of probes) {
      const res = await pending;
      expect(res.status).toBe(401);
      expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    }
  });
});

describe('abuso', () => {
  it('límite por IP: el sexto pedido de la hora → 429 sin crear nada', async () => {
    for (let i = 0; i < 5; i++) await demoSession();
    const res = await createDemo();
    expect(res.status).toBe(429);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject({
      code: 'RATE_LIMITED',
      message: 'Ya creaste varias cuentas demo. Probá de nuevo en un rato.',
    });
    expect(await userRowCount()).toBe(5);
  });

  it('el límite es por IP: otra IP puede crear', async () => {
    for (let i = 0; i < 5; i++) await demoSession();
    const res = await request(app)
      .post('/api/v1/auth/demo')
      .set('X-Forwarded-For', '203.0.113.9')
      .send({});
    expect(res.status).toBe(201);
  });

  it('tope global de cuentas demo vigentes → 503 sin crear nada', async () => {
    const capped = createApp({ now: () => now, demoMaxActive: 2 });
    await demoSession({}, capped);
    await demoSession({}, capped);
    const res = await createDemo({}, capped);
    expect(res.status).toBe(503);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      message: 'Hay muchas cuentas demo en uso ahora. Probá de nuevo en unas horas.',
    });
    expect(await userRowCount()).toBe(2);
  });

  it('las demo vencidas no cuentan para el tope', async () => {
    const capped = createApp({ now: () => now, demoMaxActive: 1 });
    await demoSession({}, capped);
    now = new Date(now.getTime() + DAY_MS + 60_000);
    // Reloj 24 h adelante: la primera ya venció, la nueva cabe.
    const res = await createDemo({}, capped);
    expect(res.status).toBe(201);
  });

  it('concurrencia contra demoMaxActive: 5 pedidos simultáneos con tope 2 → exactamente 2×201 y 3×503 (TST-036)', async () => {
    const capped = createApp({ now: () => now, demoMaxActive: 2 });
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        request(capped)
          .post('/api/v1/auth/demo')
          .set('X-Forwarded-For', `198.51.100.${i + 1}`)
          .send({}),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 201, 503, 503, 503]);
    expect(await userRowCount()).toBe(2);
  });

  it('si falla la DB del rate limit de /auth/demo → 503 sin crear usuario (TST-036)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const spy = vi.spyOn(getDb(), 'execute').mockRejectedValueOnce(new Error('db down'));
    try {
      const res = await createDemo();
      expect(res.status).toBe(503);
      expect(apiErrorSchema.parse(res.body).error.code).toBe('SERVICE_UNAVAILABLE');
      expect(await userRowCount()).toBe(0);
    } finally {
      spy.mockRestore();
      vi.restoreAllMocks();
    }
  });

  it('direcciones IPv6 de la misma subred /56 comparten el límite de /auth/demo (MED-04)', async () => {
    for (let i = 1; i <= 5; i++) {
      const res = await request(app)
        .post('/api/v1/auth/demo')
        .set('X-Forwarded-For', `2001:db8:abcd:100::${i}`)
        .send({});
      expect(res.status).toBe(201);
    }
    const sixth = await request(app)
      .post('/api/v1/auth/demo')
      .set('X-Forwarded-For', '2001:db8:abcd:100::999')
      .send({});
    expect(sixth.status).toBe(429);
    expect(apiErrorSchema.parse(sixth.body).error.code).toBe('RATE_LIMITED');
  });
});
