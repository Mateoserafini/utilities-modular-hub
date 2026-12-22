import { and, count, eq, notLike } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  authResponseSchema,
  categoryListResponseSchema,
  localDateTimeInTimeZone,
} from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { notificationDeliveries, pushSubscriptions, userModules, users } from '../../../db/schema';
import { register } from '../../../test/auth-helpers';
import { resetDb } from '../../../test/db';
import * as subscriptionsRepo from '../notifications.repository';
import type { PushPayload, PushSender, PushTarget } from '../push-sender';
import type { QstashVerifier } from '../qstash-verifier';

const VALID_KEYS = { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) };

// Miércoles 9/12/2026, 09:00 en Buenos Aires (UTC-3).
const NINE_BA = '2026-12-09T12:00:00Z';
let now = new Date(NINE_BA);
const at = (iso: string) => {
  now = new Date(iso);
};

const send = vi.fn<(target: PushTarget, payload: PushPayload) => Promise<void>>(async () => {});
const sender: PushSender = { publicKey: 'BKey', send };
const verify = vi.fn<QstashVerifier>(async ({ signature }) => signature === 'valid-signature');
const app = createApp({ now: () => now, pushSender: sender, qstashVerifier: verify });
const withoutSender = createApp({ now: () => now, qstashVerifier: verify });

const TICK = '/api/v1/internal/notifications/tick';
const tick = (target = app) =>
  request(target).post(TICK).set('Upstash-Signature', 'valid-signature').send('');

beforeEach(async () => {
  await resetDb();
  send.mockReset();
  send.mockImplementation(async () => {});
  at(NINE_BA);
});
afterAll(closeDb);

interface Session {
  id: string;
  auth: { Authorization: string };
  endpoint: string;
}

let counter = 0;
/** Usuario verificado con un dispositivo suscripto (salvo `subscribed: false`). */
async function user(
  options: { timezone?: string; subscribed?: boolean; email?: string } = {},
): Promise<Session> {
  counter += 1;
  const email = options.email ?? `user${counter}@example.com`;
  const res = await register(app, {
    email,
    ...(options.timezone ? { timezone: options.timezone } : {}),
  });
  const { data } = authResponseSchema.parse(res.body);
  const session: Session = {
    id: data.user.id,
    auth: { Authorization: `Bearer ${data.accessToken}` },
    endpoint: `https://fcm.googleapis.com/send/device-${counter}`,
  };
  if (options.subscribed !== false) {
    const sub = await request(app)
      .post('/api/v1/notifications/subscriptions')
      .set(session.auth)
      .send({
        endpoint: session.endpoint,
        keys: VALID_KEYS,
      });
    expect(sub.status).toBe(201);
  }
  return session;
}

async function prefs(s: Session, values: Record<string, unknown>) {
  const res = await request(app)
    .patch('/api/v1/notifications/preferences')
    .set(s.auth)
    .send(values);
  expect(res.status).toBe(200);
}

async function reminder(s: Session, body: object) {
  const res = await request(app).post('/api/v1/reminders').set(s.auth).send(body);
  expect(res.status).toBe(201);
  return res.body.data as { id: string };
}

async function disableModule(s: Session, key: string) {
  const res = await request(app)
    .patch(`/api/v1/users/me/modules/${key}`)
    .set(s.auth)
    .send({ enabled: false });
  expect(res.status).toBe(200);
}

const deliveries = async () =>
  (await getDb().select({ n: count() }).from(notificationDeliveries))[0]!.n;
const sentTo = (endpoint: string) => send.mock.calls.filter(([t]) => t.endpoint === endpoint);

describe('avisos de recordatorios', () => {
  it('avisa a su hora, a todos los dispositivos, con título, hora y destino', async () => {
    const s = await user();
    await request(app)
      .post('/api/v1/notifications/subscriptions')
      .set(s.auth)
      .send({
        endpoint: 'https://fcm.googleapis.com/send/second',
        keys: VALID_KEYS,
      });
    await reminder(s, { title: 'Pagar patente', date: '2026-12-09', time: '09:00' });
    expect((await tick()).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(2);
    for (const [, payload] of send.mock.calls) {
      expect(payload).toEqual({
        title: 'Recordatorio',
        body: 'Pagar patente · 09:00',
        url: '/reminders',
        tag: expect.any(String),
      });
    }
  });

  it('un segundo tick, o dos a la vez, no repiten el aviso', async () => {
    const s = await user();
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    await Promise.all([tick(), tick()]);
    await tick();
    expect(sentTo(s.endpoint)).toHaveLength(1);
    expect(await deliveries()).toBe(1);
  });

  it('ventana de 15 minutos: demorado sí, justo 15 minutos después o antes de la hora no', async () => {
    const s = await user();
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    at('2026-12-09T11:59:00Z');
    await tick();
    expect(send).not.toHaveBeenCalled();
    at('2026-12-09T12:15:00Z');
    await tick();
    expect(send).not.toHaveBeenCalled();
    at('2026-12-09T12:14:00Z');
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('con anticipación avisa antes y el cuerpo sigue mostrando la hora del recordatorio', async () => {
    const s = await user();
    await reminder(s, {
      title: 'Turno',
      date: '2026-12-09',
      time: '09:00',
      notifyBeforeMinutes: 15,
    });
    at('2026-12-09T11:45:00Z'); // 08:45 local
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![1].body).toBe('Turno · 09:00');
    at('2026-12-09T12:00:00Z'); // la hora del recordatorio: ya avisó antes
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('con un día de anticipación avisa el día anterior', async () => {
    const s = await user();
    await reminder(s, {
      title: 'Cumple',
      date: '2026-12-10',
      time: '09:00',
      notifyBeforeMinutes: 1440,
    });
    await tick(); // 9/12 09:00 local
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('avisa un recordatorio de ayer cuando el aviso cae pasada la medianoche local', async () => {
    const s = await user();
    // 23:55 del 9/12 local; el tick llega a las 00:05 del 10/12 local.
    await reminder(s, { title: 'Tarde', date: '2026-12-09', time: '23:55' });
    at('2026-12-10T03:05:00Z');
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![1].body).toBe('Tarde · 23:55');
  });

  it('usa la zona del usuario, también con horario de verano (Nueva York, 9/3/2026)', async () => {
    const s = await user({ timezone: 'America/New_York' });
    await reminder(s, { title: 'Reunión', date: '2026-03-09', time: '09:00' });
    at('2026-03-09T14:00:00Z'); // 09:00 con el desfase de invierno: todavía no era la hora
    await tick();
    expect(send).not.toHaveBeenCalled();
    at('2026-03-09T13:00:00Z'); // 09:00 EDT (UTC-4)
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('agrupa varios del mismo tick en una sola notificación', async () => {
    const s = await user();
    await reminder(s, { title: 'Segundo', date: '2026-12-09', time: '09:05' });
    await reminder(s, { title: 'Primero', date: '2026-12-09', time: '09:00' });
    at('2026-12-09T12:10:00Z');
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![1]).toEqual({
      title: '2 recordatorios',
      body: 'Primero · Segundo',
      url: '/reminders',
      tag: expect.any(String),
    });
    expect(await deliveries()).toBe(2);
    // Uno nuevo en un tick posterior llega solo, sin repetir los anteriores.
    await reminder(s, { title: 'Tercero', date: '2026-12-09', time: '09:12' });
    at('2026-12-09T12:15:00Z');
    await tick();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]![1]).toEqual({
      title: 'Recordatorio',
      body: 'Tercero · 09:12',
      url: '/reminders',
      tag: expect.any(String),
    });
  });

  it('un recordatorio que se repite avisa la ocurrencia de hoy y no la tachada', async () => {
    const s = await user();
    const r = await reminder(s, {
      title: 'Agua',
      date: '2026-12-01',
      time: '09:00',
      recurrence: 'daily',
    });
    const done = await request(app)
      .post(`/api/v1/reminders/${r.id}/complete`)
      .set(s.auth)
      .send({ date: '2026-12-09' });
    expect(done.status).toBe(200);
    await tick();
    expect(send).not.toHaveBeenCalled();
    await request(app).delete(`/api/v1/reminders/${r.id}/complete?date=2026-12-09`).set(s.auth);
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![1].body).toBe('Agua · 09:00');
  });

  it('no avisa si está hecho, sin hora, con "Sin aviso" o ya pasó la ventana', async () => {
    const s = await user();
    const done = await reminder(s, { title: 'Hecho', date: '2026-12-09', time: '09:00' });
    await request(app).post(`/api/v1/reminders/${done.id}/complete`).set(s.auth).send({});
    await reminder(s, { title: 'Sin hora', date: '2026-12-09' });
    await reminder(s, {
      title: 'Sin aviso',
      date: '2026-12-09',
      time: '09:00',
      notifyBeforeMinutes: null,
    });
    await reminder(s, { title: 'Ayer', date: '2026-12-08', time: '09:00' });
    await tick();
    expect(send).not.toHaveBeenCalled();
    expect(await deliveries()).toBe(0);
  });

  it('solo avisa a usuarios con un dispositivo y solo lo suyo', async () => {
    const ana = await user();
    const beto = await user();
    const sinDispositivo = await user({ subscribed: false });
    await reminder(ana, { title: 'De Ana', date: '2026-12-09', time: '09:00' });
    await reminder(beto, { title: 'De Beto', date: '2026-12-09', time: '09:00' });
    await reminder(sinDispositivo, { title: 'Nadie', date: '2026-12-09', time: '09:00' });
    await tick();
    expect(send).toHaveBeenCalledTimes(2);
    expect(sentTo(ana.endpoint)[0]![1].body).toBe('De Ana · 09:00');
    expect(sentTo(beto.endpoint)[0]![1].body).toBe('De Beto · 09:00');
    expect(await deliveries()).toBe(2);
  });

  it('sin envío configurado no manda ni registra nada, y después sí avisa', async () => {
    const s = await user();
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    expect((await tick(withoutSender)).status).toBe(200);
    expect(await deliveries()).toBe(0);
    await tick();
    expect(sentTo(s.endpoint)).toHaveLength(1);
  });

  it.each([
    ['el interruptor general apagado', { enabled: false }],
    ['el tipo Recordatorios apagado', { remindersEnabled: false }],
  ])('con %s no avisa', async (_name, values) => {
    const s = await user();
    await prefs(s, values);
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    await tick();
    expect(send).not.toHaveBeenCalled();
    expect(await deliveries()).toBe(0);
  });

  it('con el módulo Recordatorios desactivado no avisa', async () => {
    const s = await user();
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    await disableModule(s, 'reminders');
    await tick();
    expect(send).not.toHaveBeenCalled();
  });

  it('el horario silencioso (incluso el que cruza la medianoche) no frena los recordatorios', async () => {
    const s = await user();
    await prefs(s, { quietStart: '22:00', quietEnd: '10:00' });
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('si falla un usuario, los demás de la misma tarea reciben su aviso', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = await user();
    const healthy = await user();
    await reminder(broken, { title: 'Roto', date: '2026-12-09', time: '09:00' });
    await reminder(healthy, { title: 'Sano', date: '2026-12-09', time: '09:00' });
    // Una zona inválida hace fallar a Intl; la API no la acepta, así que se fuerza en la base.
    await getDb().update(users).set({ timezone: 'Not/AZone' }).where(eq(users.id, broken.id));
    expect((await tick()).status).toBe(200);
    expect(sentTo(healthy.endpoint)).toHaveLength(1);
    expect(sentTo(broken.endpoint)).toHaveLength(0);
    expect(warn).toHaveBeenCalledWith(
      JSON.stringify({
        event: 'notifications.user_failed',
        job: 'reminderAlertsJob',
        error: 'RangeError',
      }),
    );
    warn.mockRestore();
  });

  it('borra los avisos de más de 30 días y conserva los recientes', async () => {
    const s = await user();
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    await tick();
    expect(await deliveries()).toBe(1);
    at('2027-01-07T12:00:00Z'); // 29 días
    await tick();
    expect(await deliveries()).toBe(1);
    at('2027-01-09T12:00:00Z'); // 31 días
    await tick();
    expect(await deliveries()).toBe(0);
  });

  it('purga aunque no haya envío configurado', async () => {
    const s = await user();
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    await tick();
    at('2027-01-09T12:00:00Z');
    await tick(withoutSender);
    expect(await deliveries()).toBe(0);
  });

  it('fallo parcial (410 + 201) borra el 410 y actualiza el sano; fallo total (500) se reintenta y suma una sola falla', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = await user();
    const deadEndpoint = 'https://fcm.googleapis.com/send/dead-device';
    await request(app)
      .post('/api/v1/notifications/subscriptions')
      .set(s.auth)
      .send({ endpoint: deadEndpoint, keys: VALID_KEYS });
    await reminder(s, { title: 'Parcial', date: '2026-12-09', time: '09:00' });
    send.mockImplementation(async (target) => {
      if (target.endpoint === deadEndpoint) throw Object.assign(new Error('gone'), { statusCode: 410 });
    });
    await tick();
    const subs = await getDb().select().from(pushSubscriptions);
    expect(subs.map((row) => row.endpoint)).toEqual([s.endpoint]);
    expect(subs[0]!.lastSuccessAt).not.toBeNull();
    expect(await deliveries()).toBe(1);

    // Fallo total: el segundo tick reintenta, y el aviso suma una sola falla al dispositivo.
    send.mockReset();
    send.mockRejectedValue(Object.assign(new Error('down'), { statusCode: 500 }));
    await reminder(s, { title: 'Caído', date: '2026-12-09', time: '09:05' });
    at('2026-12-09T12:05:00Z');
    await tick();
    await tick();
    expect(send).toHaveBeenCalledTimes(2);
    const [after] = await getDb().select().from(pushSubscriptions);
    expect(after!.failureCount).toBe(1);
    send.mockResolvedValue();
    await tick();
    await tick();
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls[2]![1].body).toBe('Caído · 09:05');
  });

  it('recordatorio a las 00:05 con 15 min de anticipación avisa a las 23:50 del día anterior; completado 1 min antes no avisa', async () => {
    const s = await user();
    await reminder(s, {
      title: 'Medianoche',
      date: '2026-12-10',
      time: '00:05',
      notifyBeforeMinutes: 15,
    });
    const doneEarly = await reminder(s, {
      title: 'Tachado antes',
      date: '2026-12-10',
      time: '00:05',
      notifyBeforeMinutes: 15,
    });
    // 23:49 local del 9/12: se tacha uno 1 min antes del aviso.
    at('2026-12-10T02:49:00Z');
    await request(app).post(`/api/v1/reminders/${doneEarly.id}/complete`).set(s.auth).send({});
    // 23:50 local del 9/12: solo avisa el pendiente.
    at('2026-12-10T02:50:00Z');
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![1].body).toBe('Medianoche · 00:05');
    expect(await deliveries()).toBe(1);
  });

  it('DST spring-forward (NY): aviso de 24 h para 2026-03-09 00:05 no se pierde el 7/3 a las 23:05 (MED-10) y fall-back avisa 1 sola vez', async () => {
    const s = await user({ timezone: 'America/New_York' });
    await reminder(s, {
      title: 'Turno DST',
      date: '2026-03-09',
      time: '00:05',
      notifyBeforeMinutes: 1440,
    });
    // 2026-03-09 00:05 EDT (UTC-4) = 2026-03-09T04:05:00Z; -24h = 2026-03-08T04:05:00Z (2026-03-07 23:05 EST).
    at('2026-03-08T04:05:00Z');
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![1].body).toBe('Turno DST · 00:05');

    // Fall-back 2026-11-01 01:30 NY (ocurre dos veces): solo avisa una vez.
    send.mockClear();
    await reminder(s, { title: 'Otoño', date: '2026-11-01', time: '01:30' });
    at('2026-11-01T05:30:00Z'); // 01:30 EDT
    await tick();
    at('2026-11-01T06:30:00Z'); // 01:30 EST
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('cuerpo agrupado con muchos recordatorios largos se trunca muy por debajo de 4 KB (MED-12)', async () => {
    const s = await user();
    for (let i = 0; i < 25; i++) {
      await reminder(s, {
        title: `Recordatorio número ${String(i).padStart(2, '0')} ${'X'.repeat(80)}`,
        date: '2026-12-09',
        time: '09:00',
      });
    }
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    const payload = send.mock.calls[0]![1];
    expect(payload.title).toBe('25 recordatorios');
    expect(payload.body).toMatch(/y \d+ más$/);
    expect(Buffer.byteLength(JSON.stringify(payload), 'utf8')).toBeLessThan(1024);
  });

  it('cuenta demo vencida se purga primero en el tick y no recibe avisos (MED-12)', async () => {
    // Usamos la hora real para que el JWT acotado a demoExpiresAt sea válido durante la suscripción.
    at(new Date().toISOString());
    const demo = await request(app).post('/api/v1/auth/demo').send({});
    const { user: demoUser, accessToken } = authResponseSchema.parse(demo.body).data;
    const auth = { Authorization: `Bearer ${accessToken}` };
    const sub = await request(app)
      .post('/api/v1/notifications/subscriptions')
      .set(auth)
      .send({ endpoint: 'https://fcm.googleapis.com/send/demo-expired', keys: VALID_KEYS });
    expect(sub.status).toBe(201);
    const expiry = new Date(demoUser.demoExpiresAt!);
    const localAtExpiry = localDateTimeInTimeZone(demoUser.timezone, expiry);
    // Recordatorio cuya hora coincide exactamente con el instante de vencimiento.
    const rem = await request(app)
      .post('/api/v1/reminders')
      .set(auth)
      .send({ title: 'Demo vencida', date: localAtExpiry.date, time: localAtExpiry.time });
    expect(rem.status).toBe(201);
    at(expiry.toISOString());
    await tick();
    expect(send).not.toHaveBeenCalled();
    const remaining = await getDb().select().from(users).where(eq(users.id, demoUser.id));
    expect(remaining).toHaveLength(0);
  });
});

const EXPENSES_BODY = '¿Gastaste algo hoy? Anotalo en un toque.';
// 21:00 en Buenos Aires del 9/12.
const NINE_PM = '2026-12-10T00:00:00Z';

async function expenseCategory(s: Session, type: 'expense' | 'income') {
  const res = await request(app).get('/api/v1/expenses/categories').set(s.auth);
  return categoryListResponseSchema.parse(res.body).data.find((c) => c.type === type)!.id;
}

async function addTransaction(s: Session, type: 'expense' | 'income', occurredAt: string) {
  const res = await request(app)
    .post('/api/v1/expenses/transactions')
    .set(s.auth)
    .send({ type, amount: '100', categoryId: await expenseCategory(s, type), occurredAt });
  expect(res.status).toBe(201);
}

describe('empujoncito de gastos', () => {
  it('por defecto está apagado', async () => {
    await user();
    at(NINE_PM);
    await tick();
    expect(send).not.toHaveBeenCalled();
  });

  it('avisa a su hora, una sola vez por día', async () => {
    const s = await user();
    await prefs(s, { expensesNudgeEnabled: true });
    at(NINE_PM);
    await tick();
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![1]).toEqual({
      title: 'Gastos',
      body: EXPENSES_BODY,
      url: '/expenses',
      tag: 'expenses-nudge',
    });
    at('2026-12-10T00:10:00Z');
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    at('2026-12-11T00:00:00Z'); // el día siguiente
    await tick();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('respeta su ventana: [hora, hora + 15 min)', async () => {
    const s = await user();
    await prefs(s, { expensesNudgeEnabled: true });
    at('2026-12-09T23:59:00Z');
    await tick();
    at('2026-12-10T00:15:00Z');
    await tick();
    expect(send).not.toHaveBeenCalled();
    at('2026-12-10T00:14:00Z');
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('usa la hora elegida', async () => {
    const s = await user();
    await prefs(s, { expensesNudgeEnabled: true, expensesNudgeTime: '18:30' });
    at(NINE_PM);
    await tick();
    expect(send).not.toHaveBeenCalled();
    at('2026-12-09T21:30:00Z');
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('no avisa si hoy ya hay un gasto, pero un ingreso o un gasto de otro día no cuentan', async () => {
    const s = await user();
    await prefs(s, { expensesNudgeEnabled: true });
    await addTransaction(s, 'income', '2026-12-09');
    await addTransaction(s, 'expense', '2026-12-08');
    at(NINE_PM);
    await tick();
    expect(send).toHaveBeenCalledTimes(1);

    const otro = await user();
    await prefs(otro, { expensesNudgeEnabled: true });
    await addTransaction(otro, 'expense', '2026-12-09');
    send.mockClear();
    await tick();
    expect(sentTo(otro.endpoint)).toHaveLength(0);
  });

  it('"hoy" es el de la zona del usuario, no el de UTC', async () => {
    const s = await user();
    await prefs(s, { expensesNudgeEnabled: true });
    // Son las 00:00 del 10/12 en UTC pero las 21:00 del 9/12 local: el gasto del 9 cuenta.
    await addTransaction(s, 'expense', '2026-12-09');
    at(NINE_PM);
    await tick();
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ['el interruptor general apagado', { enabled: false }],
    ['horario silencioso 20:00 → 22:00', { quietStart: '20:00', quietEnd: '22:00' }],
    [
      'horario silencioso que cruza la medianoche 18:00 → 08:00',
      { quietStart: '18:00', quietEnd: '08:00' },
    ],
  ])('con %s no avisa y no lo registra', async (_name, values) => {
    const s = await user();
    await prefs(s, { expensesNudgeEnabled: true, ...values });
    at(NINE_PM);
    await tick();
    expect(send).not.toHaveBeenCalled();
    expect(await deliveries()).toBe(0);
  });

  it('el horario silencioso que cruza la medianoche frena también después de las 00:00', async () => {
    const s = await user();
    await prefs(s, {
      expensesNudgeEnabled: true,
      expensesNudgeTime: '07:30',
      quietStart: '22:00',
      quietEnd: '08:00',
    });
    at('2026-12-09T10:30:00Z'); // 07:30 local
    await tick();
    expect(send).not.toHaveBeenCalled();
  });

  it('un horario silencioso que no incluye la hora no frena', async () => {
    const s = await user();
    await prefs(s, { expensesNudgeEnabled: true, quietStart: '22:00', quietEnd: '08:00' });
    at(NINE_PM);
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('con el módulo Gastos desactivado no avisa', async () => {
    const s = await user();
    await prefs(s, { expensesNudgeEnabled: true });
    await disableModule(s, 'expenses');
    at(NINE_PM);
    await tick();
    expect(send).not.toHaveBeenCalled();
  });

  it('sin dispositivo o sin envío configurado no avisa ni registra', async () => {
    const sin = await user({ subscribed: false });
    await prefs(sin, { expensesNudgeEnabled: true });
    const con = await user();
    await prefs(con, { expensesNudgeEnabled: true });
    at(NINE_PM);
    await tick(withoutSender);
    expect(send).not.toHaveBeenCalled();
    expect(await deliveries()).toBe(0);
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    expect(sentTo(con.endpoint)).toHaveLength(1);
  });
});

// 20:00 en Buenos Aires del miércoles 9/12.
const EIGHT_PM = '2026-12-09T23:00:00Z';

async function habit(s: Session, body: object = {}) {
  const res = await request(app)
    .post('/api/v1/habits')
    .set(s.auth)
    .send({ name: `Hábito ${counter++}`, ...body });
  expect(res.status).toBe(201);
  return res.body.data as { id: string };
}
const check = (s: Session, id: string) =>
  request(app).post(`/api/v1/habits/${id}/toggle`).set(s.auth).send({});

describe('empujoncito de hábitos', () => {
  it('por defecto está apagado', async () => {
    const s = await user();
    await habit(s);
    at(EIGHT_PM);
    await tick();
    expect(send).not.toHaveBeenCalled();
  });

  it('cuenta los que faltan, una vez por día', async () => {
    const s = await user();
    await prefs(s, { habitsNudgeEnabled: true });
    const done = await habit(s);
    await habit(s);
    await habit(s);
    await check(s, done.id);
    at(EIGHT_PM);
    await tick();
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![1]).toEqual({
      title: 'Hábitos',
      body: 'Te faltan 2 hábitos de hoy.',
      url: '/habits',
      tag: 'habits-nudge',
    });
  });

  it('con uno solo usa el singular', async () => {
    const s = await user();
    await prefs(s, { habitsNudgeEnabled: true });
    await habit(s);
    at(EIGHT_PM);
    await tick();
    expect(send.mock.calls[0]![1].body).toBe('Te falta 1 hábito de hoy.');
  });

  it('no avisa si no queda ninguno', async () => {
    const s = await user();
    await prefs(s, { habitsNudgeEnabled: true });
    await check(s, (await habit(s)).id);
    at(EIGHT_PM);
    await tick();
    expect(send).not.toHaveBeenCalled();
    expect(await deliveries()).toBe(0);
  });

  it('no avisa sin hábitos', async () => {
    const s = await user();
    await prefs(s, { habitsNudgeEnabled: true });
    at(EIGHT_PM);
    await tick();
    expect(send).not.toHaveBeenCalled();
  });

  it('solo cuenta los que tocan hoy (días ISO: lunes = 1, miércoles = 3) y los activos', async () => {
    const s = await user();
    await prefs(s, { habitsNudgeEnabled: true });
    await habit(s, { frequencyType: 'weekdays', targetDays: [1] }); // lunes: hoy no
    await habit(s, { frequencyType: 'weekdays', targetDays: [3, 5] }); // miércoles: sí
    const archived = await habit(s);
    await check(s, archived.id);
    await request(app).delete(`/api/v1/habits/${archived.id}`).set(s.auth); // con historial: se archiva
    at(EIGHT_PM);
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![1].body).toBe('Te falta 1 hábito de hoy.');
  });

  it('respeta su ventana, el horario silencioso y el interruptor general', async () => {
    const quiet = await user();
    await prefs(quiet, { habitsNudgeEnabled: true, quietStart: '19:00', quietEnd: '21:00' });
    await habit(quiet);
    const off = await user();
    await prefs(off, { habitsNudgeEnabled: true, enabled: false });
    await habit(off);
    const normal = await user();
    await prefs(normal, { habitsNudgeEnabled: true });
    await habit(normal);
    at('2026-12-09T22:59:00Z');
    await tick();
    at('2026-12-09T23:15:00Z');
    await tick();
    expect(send).not.toHaveBeenCalled();
    at('2026-12-09T23:10:00Z');
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
    expect(sentTo(normal.endpoint)).toHaveLength(1);
  });

  it('con el módulo Hábitos desactivado no avisa', async () => {
    const s = await user();
    await prefs(s, { habitsNudgeEnabled: true });
    await habit(s);
    await disableModule(s, 'habits');
    at(EIGHT_PM);
    await tick();
    expect(send).not.toHaveBeenCalled();
  });

  it('los dos empujoncitos son independientes', async () => {
    const s = await user();
    await prefs(s, {
      expensesNudgeEnabled: true,
      expensesNudgeTime: '20:00',
      habitsNudgeEnabled: true,
    });
    await habit(s);
    at(EIGHT_PM);
    await tick();
    expect(send.mock.calls.map(([, p]) => p.title).sort()).toEqual(['Gastos', 'Hábitos']);
  });

  it('bordes exactos de horario silencioso [quietStart, quietEnd) en rango nocturno y diurno', async () => {
    // Nocturno 23:00 → 07:00
    const night = await user();
    await prefs(night, {
      expensesNudgeEnabled: true,
      expensesNudgeTime: '22:55',
      quietStart: '23:00',
      quietEnd: '07:00',
    });
    at('2026-12-10T02:00:00Z'); // 23:00 local (inclusive → frena)
    await tick();
    expect(send).not.toHaveBeenCalled();
    at('2026-12-10T01:59:00Z'); // 22:59 local → avisa
    await tick();
    expect(send).toHaveBeenCalledTimes(1);

    const morning = await user();
    await prefs(morning, {
      expensesNudgeEnabled: true,
      expensesNudgeTime: '06:55',
      quietStart: '23:00',
      quietEnd: '07:00',
    });
    send.mockClear();
    at('2026-12-09T09:59:00Z'); // 06:59 local → frena
    await tick();
    expect(send).not.toHaveBeenCalled();
    at('2026-12-09T10:00:00Z'); // 07:00 local (exclusive → avisa)
    await tick();
    expect(send).toHaveBeenCalledTimes(1);

    // Diurno 20:00 → 22:00
    const day = await user();
    await prefs(day, {
      expensesNudgeEnabled: true,
      expensesNudgeTime: '21:55',
      quietStart: '20:00',
      quietEnd: '22:00',
    });
    send.mockClear();
    at('2026-12-10T00:59:00Z'); // 21:59 local → frena
    await tick();
    expect(send).not.toHaveBeenCalled();
    at('2026-12-10T01:00:00Z'); // 22:00 local → avisa
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('concurrencia en empujoncitos envía exactamente 1 de cada tipo y funciona sin fila en user_modules', async () => {
    const s = await user();
    await prefs(s, {
      expensesNudgeEnabled: true,
      expensesNudgeTime: '20:00',
      habitsNudgeEnabled: true,
    });
    await habit(s);
    // Sin filas en user_modules = todos los módulos activos.
    await getDb().delete(userModules).where(and(eq(userModules.userId, s.id)));
    at(EIGHT_PM);
    await Promise.all([tick(), tick()]);
    expect(send.mock.calls.map(([, p]) => p.title).sort()).toEqual(['Gastos', 'Hábitos']);
  });
});

const failWith = (statusCode?: number) =>
  Object.assign(new Error('push failed'), statusCode === undefined ? {} : { statusCode });

/** Avisos registrados, sin contar la marca que deja un aviso liberado para reintentar. */
const registered = async () =>
  (
    await getDb()
      .select({ n: count() })
      .from(notificationDeliveries)
      .where(notLike(notificationDeliveries.refKey, 'retry:%'))
  )[0]!.n;
const failureCounts = async () =>
  (await getDb().select().from(pushSubscriptions)).map((row) => row.failureCount);

async function secondDevice(s: Session) {
  const endpoint = `${s.endpoint}-second`;
  const res = await request(app)
    .post('/api/v1/notifications/subscriptions')
    .set(s.auth)
    .send({ endpoint, keys: VALID_KEYS });
  expect(res.status).toBe(201);
  return endpoint;
}

describe('reintento de un aviso que ningún dispositivo aceptó', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['red o timeout', undefined],
    ['429', 429],
    ['500', 500],
    ['503', 503],
  ])('ante %s libera el registro y el próximo tick reintenta', async (_name, status) => {
    const s = await user();
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    send.mockRejectedValueOnce(failWith(status));
    await tick();
    expect(await registered()).toBe(0);
    at('2026-12-09T12:05:00Z');
    await tick();
    await tick();
    expect(send).toHaveBeenCalledTimes(2);
    expect(await registered()).toBe(1);
  });

  it('los reintentos terminan con la ventana de 15 minutos', async () => {
    const s = await user();
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    send.mockRejectedValue(failWith(500));
    for (const minute of ['00', '05', '10', '15', '20']) {
      at(`2026-12-09T12:${minute}:00Z`);
      await tick();
    }
    expect(send).toHaveBeenCalledTimes(3);
    expect(await registered()).toBe(0);
  });

  it('un aviso suma a lo sumo una falla por dispositivo, sin importar los intentos', async () => {
    const s = await user();
    await secondDevice(s);
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    send.mockRejectedValue(failWith(500));
    for (const minute of ['00', '05', '10']) {
      at(`2026-12-09T12:${minute}:00Z`);
      await tick();
    }
    expect(send).toHaveBeenCalledTimes(6);
    expect(await failureCounts()).toEqual([1, 1]);
  });

  it('un aviso nuevo agrupado con uno reintentado sí suma su falla', async () => {
    const s = await user();
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    await reminder(s, { title: 'Dos', date: '2026-12-09', time: '09:05' });
    send.mockRejectedValue(failWith(500));
    await tick();
    expect(await failureCounts()).toEqual([1]);
    at('2026-12-09T12:05:00Z');
    await tick();
    expect(await failureCounts()).toEqual([2]);
    at('2026-12-09T12:10:00Z');
    await tick();
    expect(send).toHaveBeenCalledTimes(3);
    expect(await failureCounts()).toEqual([2]);
  });

  it('un dispositivo que siempre falla se borra recién con 10 avisos fallidos', async () => {
    const s = await user();
    await prefs(s, { expensesNudgeEnabled: true });
    send.mockRejectedValue(failWith(500));
    const nudgeDay = async (day: number) => {
      for (const minute of [0, 5, 10]) {
        at(new Date(Date.parse(NINE_PM) + (day * 1440 + minute) * 60_000).toISOString());
        await tick();
      }
    };
    for (let day = 0; day < 9; day++) await nudgeDay(day);
    expect(send).toHaveBeenCalledTimes(27);
    expect(await failureCounts()).toEqual([9]);
    await nudgeDay(9);
    expect(send).toHaveBeenCalledTimes(28);
    expect(await failureCounts()).toEqual([]);
  });

  it('un empujoncito fallido se reintenta dentro de su ventana', async () => {
    const s = await user();
    await prefs(s, { expensesNudgeEnabled: true });
    send.mockRejectedValueOnce(failWith(503));
    at(NINE_PM);
    await tick();
    expect(await registered()).toBe(0);
    at('2026-12-10T00:05:00Z');
    await tick();
    await tick();
    expect(send).toHaveBeenCalledTimes(2);
    expect(await registered()).toBe(1);
  });

  it('si un dispositivo aceptó, no se reintenta aunque otro falle', async () => {
    const s = await user();
    const second = await secondDevice(s);
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    send.mockImplementation(async (target) => {
      if (target.endpoint === second) throw failWith(500);
    });
    await tick();
    await tick();
    expect(send).toHaveBeenCalledTimes(2);
    expect(await deliveries()).toBe(1);
  });

  it('si el envío se aceptó pero falla anotarlo, no se reintenta', async () => {
    const s = await user();
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    const markSuccess = vi
      .spyOn(subscriptionsRepo, 'markSuccess')
      .mockRejectedValue(new Error('db down'));
    await tick();
    await tick();
    expect(markSuccess).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(await deliveries()).toBe(1);
  });

  it.each([404, 410, 400, 403])(
    'ante %i en todos los dispositivos conserva el registro',
    async (status) => {
      const s = await user();
      await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
      send.mockRejectedValue(failWith(status));
      await tick();
      await tick();
      expect(send).toHaveBeenCalledTimes(1);
      expect(await deliveries()).toBe(1);
    },
  );

  it('con un dispositivo dado de baja y otro con falla pasajera, reintenta el que queda', async () => {
    const s = await user();
    const second = await secondDevice(s);
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    send.mockImplementation(async (target) => {
      throw failWith(target.endpoint === second ? 500 : 410);
    });
    await tick();
    expect(await registered()).toBe(0);
    send.mockReset();
    send.mockResolvedValue();
    await tick();
    expect(send.mock.calls.map(([target]) => target.endpoint)).toEqual([second]);
    expect(await registered()).toBe(1);
  });
});

describe('un recordatorio que cambia de horario', () => {
  const change = async (s: Session, id: string, body: object) => {
    const res = await request(app).patch(`/api/v1/reminders/${id}`).set(s.auth).send(body);
    expect(res.status).toBe(200);
  };
  /** Registro con la clave anterior (`id:fecha`), como lo dejó la versión ya desplegada. */
  const oldDelivery = (s: Session, id: string, createdAt: string) =>
    getDb()
      .insert(notificationDeliveries)
      .values({
        userId: s.id,
        kind: 'reminder',
        refKey: `${id}:2026-12-09`,
        createdAt: new Date(createdAt),
      });

  it('vuelve a avisar si cambia la hora el mismo día', async () => {
    const s = await user();
    const r = await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    await tick();
    await change(s, r.id, { time: '09:30' });
    at('2026-12-09T12:30:00Z');
    await tick();
    await tick();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]![1].body).toBe('Uno · 09:30');
  });

  it('vuelve a avisar si cambia la anticipación y eso mueve el momento del aviso', async () => {
    const s = await user();
    const r = await reminder(s, {
      title: 'Uno',
      date: '2026-12-09',
      time: '09:30',
      notifyBeforeMinutes: 60,
    });
    at('2026-12-09T11:30:00Z'); // 08:30 local
    await tick();
    await change(s, r.id, { notifyBeforeMinutes: 15 });
    at('2026-12-09T12:15:00Z'); // 09:15 local
    await tick();
    await tick();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('no repite un aviso registrado con la clave anterior', async () => {
    const s = await user();
    const r = await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    await oldDelivery(s, r.id, NINE_BA);
    at('2026-12-09T12:05:00Z');
    await tick();
    expect(send).not.toHaveBeenCalled();
  });

  it('un registro con la clave anterior no frena una hora posterior a ese aviso', async () => {
    const s = await user();
    const r = await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:30' });
    await oldDelivery(s, r.id, NINE_BA);
    at('2026-12-09T12:30:00Z');
    await tick();
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe('una tarea del despertador que falla', () => {
  it('se loguea con el tipo de error y sin su mensaje', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const target = createApp({
      qstashVerifier: verify,
      tickJobs: [
        async function brokenJob() {
          throw new TypeError('user@example.com');
        },
      ],
    });
    expect((await tick(target)).status).toBe(200);
    expect(warn.mock.calls).toEqual([
      [
        JSON.stringify({
          event: 'notifications.job_failed',
          job: 'brokenJob',
          error: 'TypeError',
        }),
      ],
    ]);
    warn.mockRestore();
  });
});

describe('entrega a un teléfono dormido (TTL, urgencia y tag)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const deliveryOf = (call: number) => (send.mock.calls[call] as unknown[])[2];
  const tagOf = (call: number) => send.mock.calls[call]![1].tag;

  it('un recordatorio sale urgente y vive 6 horas, con el mismo tag al reintentar', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const s = await user();
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    send.mockRejectedValueOnce(Object.assign(new Error('timeout'), { statusCode: 500 }));
    await tick();
    at('2026-12-09T12:05:00Z');
    await tick();
    expect(deliveryOf(0)).toEqual({ ttl: 21_600, urgency: 'high' });
    expect(deliveryOf(1)).toEqual({ ttl: 21_600, urgency: 'high' });
    expect(tagOf(0)).toEqual(expect.stringMatching(/^reminder-[0-9a-f]{16}$/));
    expect(tagOf(1)).toBe(tagOf(0));
  });

  it('avisos distintos llevan tags distintos, aunque el título sea igual', async () => {
    const s = await user();
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:00' });
    await tick();
    await reminder(s, { title: 'Uno', date: '2026-12-09', time: '09:12' });
    at('2026-12-09T12:15:00Z');
    await tick();
    expect(tagOf(1)).not.toBe(tagOf(0));
  });

  it('el empujoncito de gastos no vive más allá del día local del usuario', async () => {
    const s = await user({ timezone: 'Asia/Tokyo' });
    await prefs(s, { expensesNudgeEnabled: true });
    at('2026-12-09T12:10:00Z'); // 21:10 en Tokio: quedan 2 h 50 min del día.
    await tick();
    expect(deliveryOf(0)).toEqual({ ttl: 10_200, urgency: 'high' });
    expect(tagOf(0)).toBe('expenses-nudge');
  });

  it('el empujoncito de hábitos, igual', async () => {
    const s = await user();
    await prefs(s, { habitsNudgeEnabled: true });
    await habit(s);
    at('2026-12-09T23:00:00Z'); // 20:00 en Buenos Aires: quedan 4 h.
    await tick();
    expect(deliveryOf(0)).toEqual({ ttl: 14_400, urgency: 'high' });
    expect(tagOf(0)).toBe('habits-nudge');
  });
});
