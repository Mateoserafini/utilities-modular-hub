import { createHash, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiErrorSchema, authResponseSchema, testPushResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { pushSubscriptions, users } from '../../../db/schema';
import { register } from '../../../test/auth-helpers';
import { resetDb } from '../../../test/db';
import type { PushSender } from '../push-sender';
import type { QstashVerifier } from '../qstash-verifier';
import { purgeDemoAccountsJob } from '../../auth/demo.jobs';
import {
  DEMO_MAX_PUSH_SUBSCRIPTIONS,
  MAX_PUSH_SUBSCRIPTIONS,
  SUBSCRIPTION_CAP_MESSAGE,
  tickJobs,
} from '../notifications.service';

const PUBLIC_KEY = 'BPublicKeyForTests';
const send = vi.fn<PushSender['send']>(async () => {});
const sender: PushSender = { publicKey: PUBLIC_KEY, send };
const verify = vi.fn<QstashVerifier>(async ({ signature }) => signature === 'valid-signature');
const job = vi.fn(async () => {});

const app = createApp({ pushSender: sender, qstashVerifier: verify, tickJobs: [job] });
const unconfigured = createApp();

const TICK = '/api/v1/internal/notifications/tick';
const endpointA = 'https://fcm.googleapis.com/send/device-a-secret-endpoint';
const endpointB = 'https://fcm.googleapis.com/send/device-b-secret-endpoint';
const VALID_P256DH = 'B'.repeat(87);
const VALID_AUTH = 'A'.repeat(22);
const OTHER_P256DH = 'C'.repeat(87);
const OTHER_AUTH = 'D'.repeat(22);
const subscription = (endpoint = endpointA, keys = { p256dh: VALID_P256DH, auth: VALID_AUTH }) => ({
  endpoint,
  keys,
});

beforeEach(async () => {
  await resetDb();
  send.mockReset();
  send.mockImplementation(async () => {});
  verify.mockClear();
  job.mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(closeDb);

async function login(email = 'ana@example.com', target = app) {
  const res = await register(target, { email });
  return authResponseSchema.parse(res.body).data.accessToken;
}

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

async function subscribe(t: string, body: object = subscription(), target = app) {
  return request(target).post('/api/v1/notifications/subscriptions').set(auth(t)).send(body);
}

async function rows() {
  return getDb().select().from(pushSubscriptions);
}

function errorCode(res: request.Response): string {
  return apiErrorSchema.parse(res.body).error.code;
}

const gone = (statusCode: number) => Object.assign(new Error('push error'), { statusCode });

describe('GET /api/v1/notifications/vapid-public-key', () => {
  it('es público y devuelve la clave configurada', async () => {
    const res = await request(app).get('/api/v1/notifications/vapid-public-key');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { publicKey: PUBLIC_KEY } });
  });

  it('sin VAPID → 503 con mensaje claro', async () => {
    const res = await request(unconfigured).get('/api/v1/notifications/vapid-public-key');
    expect(res.status).toBe(503);
    expect(errorCode(res)).toBe('SERVICE_UNAVAILABLE');
    expect(res.body.error.message).toBe(
      'Las notificaciones todavía no están configuradas en el servidor.',
    );
  });
});

describe('autenticación', () => {
  it('las rutas privadas piden token (401)', async () => {
    for (const [method, path] of [
      ['post', '/api/v1/notifications/subscriptions'],
      ['delete', '/api/v1/notifications/subscriptions'],
      ['post', '/api/v1/notifications/test'],
      ['get', '/api/v1/notifications/subscriptions'],
      ['delete', '/api/v1/notifications/subscriptions/7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f'],
    ] as const) {
      const res = await request(app)[method](path).send({});
      expect(res.status, `${method} ${path}`).toBe(401);
    }
    expect(await rows()).toHaveLength(0);
  });

  it('un usuario sin verificar recibe 403 EMAIL_NOT_VERIFIED', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Sin verificar',
      email: 'nov@example.com',
      password: 'secreta123',
      timezone: 'America/Argentina/Buenos_Aires',
    });
    const t = authResponseSchema.parse(reg.body).data.accessToken;
    const res = await subscribe(t);
    expect(res.status).toBe(403);
    expect(errorCode(res)).toBe('EMAIL_NOT_VERIFIED');
    expect(await rows()).toHaveLength(0);
  });
});

describe('POST /api/v1/notifications/subscriptions', () => {
  it('guarda el dispositivo (201), con el user agent recortado, y no devuelve credenciales', async () => {
    const t = await login();
    const res = await request(app)
      .post('/api/v1/notifications/subscriptions')
      .set(auth(t))
      .set('User-Agent', 'U'.repeat(400))
      .send({ ...subscription(), expirationTime: null });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ data: { id: expect.any(String) } });
    expect(JSON.stringify(res.body)).not.toContain('secret');
    const [row] = await rows();
    expect(row).toMatchObject({
      endpoint: endpointA,
      p256dh: VALID_P256DH,
      auth: VALID_AUTH,
      failureCount: 0,
      lastSuccessAt: null,
    });
    expect(row!.userAgent).toBe('U'.repeat(255));
  });

  it('sin User-Agent guarda userAgent en null', async () => {
    const t = await login();
    const res = await request(app)
      .post('/api/v1/notifications/subscriptions')
      .set(auth(t))
      .unset('User-Agent')
      .send(subscription());
    expect(res.status).toBe(201);
    expect((await rows())[0]!.userAgent).toBeNull();
  });

  it('repetir el mismo endpoint no duplica y actualiza las claves y el contador de fallas', async () => {
    const t = await login();
    const first = await subscribe(t);
    await getDb().update(pushSubscriptions).set({ failureCount: 3 });
    const res = await subscribe(t, {
      endpoint: endpointA,
      keys: { p256dh: OTHER_P256DH, auth: OTHER_AUTH },
    });
    expect(res.status).toBe(201);
    expect(res.body.data.id).toBe(first.body.data.id);
    const all = await rows();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ p256dh: OTHER_P256DH, auth: OTHER_AUTH, failureCount: 0 });
  });

  it('un endpoint de otro usuario pasa al usuario actual', async () => {
    const ana = await login('ana@example.com');
    const beto = await login('beto@example.com');
    await subscribe(ana);
    const res = await subscribe(beto);
    expect(res.status).toBe(201);
    const all = await rows();
    expect(all).toHaveLength(1);
    const [betoRow] = await getDb().select().from(users).where(eq(users.email, 'beto@example.com'));
    expect(all[0]!.userId).toBe(betoRow!.id);
    // El anterior dueño ya no recibe nada en ese dispositivo.
    const test = await request(app).post('/api/v1/notifications/test').set(auth(ana));
    expect(testPushResponseSchema.parse(test.body).data).toEqual({ sent: 0, failed: 0 });
    expect(send).not.toHaveBeenCalled();
  });

  it('valida la suscripción (400) sin guardar nada', async () => {
    const t = await login();
    const bad = [
      {},
      { endpoint: 'http://push.example.com/x', keys: { p256dh: 'a', auth: 'b' } },
      { endpoint: 'no-es-url', keys: { p256dh: 'a', auth: 'b' } },
      { endpoint: endpointA },
      { endpoint: endpointA, keys: { p256dh: '', auth: 'b' } },
      { endpoint: endpointA, keys: { p256dh: 'a' } },
    ];
    for (const body of bad) {
      const res = await subscribe(t, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(errorCode(res)).toBe('VALIDATION_ERROR');
    }
    expect(await rows()).toHaveLength(0);
  });

  it('sin VAPID → 503 y no guarda nada', async () => {
    const t = await login('ana@example.com', unconfigured);
    const res = await subscribe(t, subscription(), unconfigured);
    expect(res.status).toBe(503);
    expect(errorCode(res)).toBe('SERVICE_UNAVAILABLE');
    expect(await rows()).toHaveLength(0);
  });

  it('tope de dispositivos en cuenta normal (10): el 11.º nuevo → 409 CONFLICT, pero actualizar uno propio sigue funcionando', async () => {
    const t = await login();
    for (let i = 0; i < MAX_PUSH_SUBSCRIPTIONS; i++) {
      const res = await subscribe(t, subscription(`https://fcm.googleapis.com/send/dev-${i}`));
      expect(res.status).toBe(201);
    }
    const over = await subscribe(t, subscription('https://fcm.googleapis.com/send/dev-extra'));
    expect(over.status).toBe(409);
    expect(apiErrorSchema.parse(over.body).error).toMatchObject({
      code: 'CONFLICT',
      message: SUBSCRIPTION_CAP_MESSAGE,
    });
    // Actualizar un endpoint que ya pertenece al usuario sigue permitido aunque esté en el tope.
    const upsertOwn = await subscribe(
      t,
      subscription('https://fcm.googleapis.com/send/dev-0', {
        p256dh: OTHER_P256DH,
        auth: OTHER_AUTH,
      }),
    );
    expect(upsertOwn.status).toBe(201);
    expect(await rows()).toHaveLength(MAX_PUSH_SUBSCRIPTIONS);
  });

  it('tope de dispositivos en cuenta demo (2): el 3.º nuevo → 409 CONFLICT y actualizar uno propio sigue permitido', async () => {
    const demo = await request(app).post('/api/v1/auth/demo').send({});
    const t = authResponseSchema.parse(demo.body).data.accessToken;
    for (let i = 0; i < DEMO_MAX_PUSH_SUBSCRIPTIONS; i++) {
      expect((await subscribe(t, subscription(`https://fcm.googleapis.com/send/demo-${i}`))).status).toBe(
        201,
      );
    }
    const over = await subscribe(t, subscription('https://fcm.googleapis.com/send/demo-extra'));
    expect(over.status).toBe(409);
    expect(apiErrorSchema.parse(over.body).error).toMatchObject({
      code: 'CONFLICT',
      message: SUBSCRIPTION_CAP_MESSAGE,
    });
    expect(
      (await subscribe(t, subscription('https://fcm.googleapis.com/send/demo-0'))).status,
    ).toBe(201);
  });

  it('rate limit por usuario en POST /subscriptions → 429 RATE_LIMITED sin afectar a otro usuario', async () => {
    const ana = await login('ana@example.com');
    const beto = await login('beto@example.com');
    for (let i = 0; i < 20; i++) {
      expect((await subscribe(ana, subscription(endpointA))).status).toBe(201);
    }
    const limited = await subscribe(ana, subscription(endpointA));
    expect(limited.status).toBe(429);
    expect(errorCode(limited)).toBe('RATE_LIMITED');
    expect((await subscribe(beto, subscription(endpointB))).status).toBe(201);
  });
});

describe('DELETE /api/v1/notifications/subscriptions', () => {
  it('borra la propia por body y por query (204)', async () => {
    const t = await login();
    await subscribe(t, subscription(endpointA));
    await subscribe(t, subscription(endpointB));
    const byBody = await request(app)
      .delete('/api/v1/notifications/subscriptions')
      .set(auth(t))
      .send({ endpoint: endpointA });
    expect(byBody.status).toBe(204);
    expect((await rows()).map((r) => r.endpoint)).toEqual([endpointB]);
    const byQuery = await request(app)
      .delete('/api/v1/notifications/subscriptions')
      .set(auth(t))
      .query({ endpoint: endpointB });
    expect(byQuery.status).toBe(204);
    expect(await rows()).toHaveLength(0);
  });

  it('es idempotente: un endpoint inexistente también da 204', async () => {
    const t = await login();
    const res = await request(app)
      .delete('/api/v1/notifications/subscriptions')
      .set(auth(t))
      .send({ endpoint: endpointA });
    expect(res.status).toBe(204);
  });

  it('no borra la de otro usuario (204 sin cambios)', async () => {
    const ana = await login('ana@example.com');
    const beto = await login('beto@example.com');
    await subscribe(ana);
    const res = await request(app)
      .delete('/api/v1/notifications/subscriptions')
      .set(auth(beto))
      .send({ endpoint: endpointA });
    expect(res.status).toBe(204);
    expect(await rows()).toHaveLength(1);
  });

  it('sin endpoint o con uno inválido → 400', async () => {
    const t = await login();
    await subscribe(t);
    for (const send of [{}, { endpoint: 'http://push.example.com/x' }]) {
      const res = await request(app)
        .delete('/api/v1/notifications/subscriptions')
        .set(auth(t))
        .send(send);
      expect(res.status).toBe(400);
      expect(errorCode(res)).toBe('VALIDATION_ERROR');
    }
    expect(await rows()).toHaveLength(1);
  });

  it('funciona aunque el server no tenga VAPID (para poder limpiar)', async () => {
    const t = await login('ana@example.com', unconfigured);
    const res = await request(unconfigured)
      .delete('/api/v1/notifications/subscriptions')
      .set(auth(t))
      .send({ endpoint: endpointA });
    expect(res.status).toBe(204);
  });
});

describe('POST /api/v1/notifications/test', () => {
  const testPush = (t: string, target = app) =>
    request(target).post('/api/v1/notifications/test').set(auth(t));

  it('envía el mensaje a todos los dispositivos del usuario y cuenta los envíos', async () => {
    const ana = await login('ana@example.com');
    const beto = await login('beto@example.com');
    await subscribe(ana, subscription(endpointA));
    await subscribe(ana, subscription(endpointB));
    await subscribe(beto, subscription('https://fcm.googleapis.com/send/beto'));
    const res = await testPush(ana);
    expect(res.status).toBe(200);
    expect(testPushResponseSchema.parse(res.body).data).toEqual({ sent: 2, failed: 0 });
    expect(send).toHaveBeenCalledTimes(2);
    const targets = send.mock.calls.map(([target]) => target.endpoint).sort();
    expect(targets).toEqual([endpointA, endpointB]);
    expect(send.mock.calls[0]![0]).toMatchObject({
      p256dh: VALID_P256DH,
      auth: VALID_AUTH,
    });
    expect(send.mock.calls[0]![1]).toEqual({
      title: 'Utilities Hub',
      body: '¡Listo! Las notificaciones funcionan en este dispositivo.',
      url: '/profile',
    });
    expect(send.mock.calls[0]![2]).toEqual({ ttl: 60, urgency: 'high' });
    const all = await rows();
    expect(all.filter((r) => r.lastSuccessAt !== null)).toHaveLength(2);
  });

  it('sin dispositivos devuelve 0 y 0', async () => {
    const res = await testPush(await login());
    expect(testPushResponseSchema.parse(res.body).data).toEqual({ sent: 0, failed: 0 });
    expect(send).not.toHaveBeenCalled();
  });

  it('un 410 o 404 del servicio push borra esa suscripción y cuenta como fallido', async () => {
    const t = await login();
    await subscribe(t, subscription(endpointA));
    await subscribe(t, subscription(endpointB));
    send.mockImplementation(async (target) => {
      if (target.endpoint === endpointA) throw gone(410);
    });
    const res = await testPush(t);
    expect(testPushResponseSchema.parse(res.body).data).toEqual({ sent: 1, failed: 1 });
    expect((await rows()).map((r) => r.endpoint)).toEqual([endpointB]);

    send.mockImplementation(async () => {
      throw gone(404);
    });
    const res2 = await testPush(t);
    expect(testPushResponseSchema.parse(res2.body).data).toEqual({ sent: 0, failed: 1 });
    expect(await rows()).toHaveLength(0);
  });

  it('otro error suma failure_count, conserva la suscripción y un envío bueno lo reinicia', async () => {
    const t = await login();
    await subscribe(t);
    send.mockImplementation(async () => {
      throw gone(500);
    });
    const res = await testPush(t);
    expect(testPushResponseSchema.parse(res.body).data).toEqual({ sent: 0, failed: 1 });
    await testPush(t);
    expect((await rows())[0]).toMatchObject({ failureCount: 2, lastSuccessAt: null });

    send.mockImplementation(async () => {});
    const ok = await testPush(t);
    expect(testPushResponseSchema.parse(ok.body).data).toEqual({ sent: 1, failed: 0 });
    const [row] = await rows();
    expect(row!.failureCount).toBe(0);
    expect(row!.lastSuccessAt).not.toBeNull();
  });

  it('un error sin código de estado (red) también cuenta como fallido sin borrar', async () => {
    const t = await login();
    await subscribe(t);
    send.mockRejectedValue(new Error('ECONNRESET'));
    const res = await testPush(t);
    expect(testPushResponseSchema.parse(res.body).data).toEqual({ sent: 0, failed: 1 });
    expect((await rows())[0]!.failureCount).toBe(1);
  });

  it('tope de 5 pedidos cada 10 minutos por usuario (429 RATE_LIMITED); otro usuario no se ve afectado', async () => {
    const t = await login('ana@example.com');
    const other = await login('beto@example.com');
    for (let i = 0; i < 5; i++) expect((await testPush(t)).status).toBe(200);
    const res = await testPush(t);
    expect(res.status).toBe(429);
    expect(errorCode(res)).toBe('RATE_LIMITED');
    expect((await testPush(other)).status).toBe(200);
  });

  it('sin VAPID → 503 sin gastar cupo del límite', async () => {
    const t = await login('ana@example.com', unconfigured);
    for (let i = 0; i < 6; i++) {
      const res = await testPush(t, unconfigured);
      expect(res.status).toBe(503);
      expect(errorCode(res)).toBe('SERVICE_UNAVAILABLE');
    }
    // Con el server ya configurado, el mismo usuario conserva los 5 pedidos.
    for (let i = 0; i < 5; i++) expect((await testPush(t)).status).toBe(200);
  });

  it('los logs no incluyen el endpoint ni las claves', async () => {
    const spies = [
      vi.spyOn(console, 'log').mockImplementation(() => {}),
      vi.spyOn(console, 'warn').mockImplementation(() => {}),
      vi.spyOn(console, 'error').mockImplementation(() => {}),
    ];
    const t = await login();
    await subscribe(t);
    send.mockRejectedValue(gone(500));
    await testPush(t);
    const logged = spies.flatMap((spy) => spy.mock.calls.flat()).join(' ');
    expect(logged).toContain('notifications.push_failed');
    for (const secret of [endpointA, 'device-a-secret', VALID_P256DH, VALID_AUTH]) {
      expect(logged).not.toContain(secret);
    }
  });

  it('tras 10 fallas seguidas la suscripción se poda automáticamente y deja de recibir envíos', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const t = await login();
    await subscribe(t);
    await getDb().update(pushSubscriptions).set({ failureCount: 9 });
    send.mockRejectedValueOnce(gone(500));
    const res = await testPush(t);
    expect(testPushResponseSchema.parse(res.body).data).toEqual({ sent: 0, failed: 1 });
    expect(await rows()).toHaveLength(0);
  });

  it('tickJobs corre purgeDemoAccountsJob primero', () => {
    expect(tickJobs[0]).toBe(purgeDemoAccountsJob);
  });
});

describe('POST /api/v1/internal/notifications/tick', () => {
  const tick = (signature?: string, body = '{"source":"qstash"}', type = 'application/json') => {
    const req = request(app).post(TICK).set('Content-Type', type);
    if (signature) req.set('Upstash-Signature', signature);
    return req.send(body);
  };

  it('sin firma → 401 y no corre nada', async () => {
    const res = await tick();
    expect(res.status).toBe(401);
    expect(errorCode(res)).toBe('UNAUTHORIZED');
    expect(verify).not.toHaveBeenCalled();
    expect(job).not.toHaveBeenCalled();
  });

  it('firma inválida → 401 y no corre nada', async () => {
    const res = await tick('forged');
    expect(res.status).toBe(401);
    expect(errorCode(res)).toBe('UNAUTHORIZED');
    expect(verify).toHaveBeenCalledTimes(1);
    expect(job).not.toHaveBeenCalled();
  });

  it('firma válida → 200 { ok: true }, corre la lista de tareas y loguea sin datos sensibles', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const res = await tick('valid-signature');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { ok: true } });
    expect(job).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(JSON.stringify({ event: 'notifications.tick', jobs: 1 }));
  });

  it('con las tareas por defecto (fase 3) loguea cuántas corrió y responde 200', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const plain = createApp({ qstashVerifier: verify });
    const res = await request(plain)
      .post(TICK)
      .set('Upstash-Signature', 'valid-signature')
      .send('');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { ok: true } });
    expect(log).toHaveBeenCalledWith(
      JSON.stringify({ event: 'notifications.tick', jobs: tickJobs.length }),
    );
  });

  it('una tarea que falla no frena a las demás: se loguea y el tick responde 200', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const order: string[] = [];
    const broken = async function brokenJob() {
      order.push('broken');
      throw new Error('db down');
    };
    const healthy = vi.fn(async () => {
      order.push('healthy');
    });
    const target = createApp({ qstashVerifier: verify, tickJobs: [broken, healthy] });
    const res = await request(target)
      .post(TICK)
      .set('Upstash-Signature', 'valid-signature')
      .send('');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { ok: true } });
    expect(order).toEqual(['broken', 'healthy']);
    expect(warn).toHaveBeenCalledWith(
      JSON.stringify({ event: 'notifications.job_failed', job: 'brokenJob', error: 'Error' }),
    );
  });

  it('las tareas reciben la hora del reloj y el envío push', async () => {
    const at = new Date('2026-03-10T12:00:00Z');
    const target = createApp({
      qstashVerifier: verify,
      pushSender: sender,
      tickJobs: [job],
      now: () => at,
    });
    await request(target).post(TICK).set('Upstash-Signature', 'valid-signature').send('');
    expect(job).toHaveBeenCalledWith({ now: at, sender });
  });

  it('es idempotente: repetir la llamada responde igual y no deja estado', async () => {
    const first = await tick('valid-signature');
    const second = await tick('valid-signature');
    expect(second.status).toBe(first.status);
    expect(second.body).toEqual(first.body);
    expect(await rows()).toHaveLength(0);
  });

  it('el verificador recibe el cuerpo crudo exacto y la firma', async () => {
    const raw = '{ "a":   1,\n "b": [1,2 ] }';
    const res = await tick('valid-signature', raw);
    expect(res.status).toBe(200);
    expect(verify).toHaveBeenCalledWith({ signature: 'valid-signature', body: raw });
  });

  it('con otro Content-Type o un JSON inválido no falla por el parseo: verifica los bytes', async () => {
    const text = await tick('valid-signature', 'texto plano ñ', 'text/plain');
    expect(text.status).toBe(200);
    expect(verify).toHaveBeenLastCalledWith({
      signature: 'valid-signature',
      body: 'texto plano ñ',
    });
    const broken = await tick('valid-signature', '{no es json');
    expect(broken.status).toBe(200);
    expect(verify).toHaveBeenLastCalledWith({ signature: 'valid-signature', body: '{no es json' });
  });

  it('sin claves de QStash → 503 y no corre nada', async () => {
    const res = await request(unconfigured)
      .post(TICK)
      .set('Upstash-Signature', 'valid-signature')
      .send('{}');
    expect(res.status).toBe(503);
    expect(errorCode(res)).toBe('SERVICE_UNAVAILABLE');
  });

  it('no usa JWT: un access token no reemplaza la firma', async () => {
    const t = await login();
    const res = await request(app).post(TICK).set(auth(t)).send('{}');
    expect(res.status).toBe(401);
  });

  it('el resto de la API sigue leyendo JSON con express.json', async () => {
    await tick('valid-signature');
    const echo = await request(app).post('/api/v1/__echo').send({ hola: 'mundo' });
    expect(echo.status).toBe(200);
    expect(echo.body).toEqual({ data: { hola: 'mundo' } });
    const invalid = await request(app)
      .post('/api/v1/__echo')
      .set('Content-Type', 'application/json')
      .send('{no es json');
    expect(invalid.status).toBe(400);
    expect(errorCode(invalid)).toBe('INVALID_JSON');
  });
});

const hashOf = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex');
const SUBS = '/api/v1/notifications/subscriptions';
const listDevices = (t: string) => request(app).get(SUBS).set(auth(t));

describe('GET /api/v1/notifications/subscriptions', () => {
  it('lista solo los dispositivos propios, sin endpoint, claves ni user agent', async () => {
    const ana = await login();
    const beto = await login('beto@example.com');
    const ua =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36';
    await request(app).post(SUBS).set(auth(ana)).set('User-Agent', ua).send(subscription());
    await subscribe(beto, subscription(endpointB));
    const res = await listDevices(ana);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [
        {
          id: expect.any(String),
          label: 'Chrome en Windows',
          createdAt: expect.any(String),
          lastSuccessAt: null,
          endpointHash: hashOf(endpointA),
        },
      ],
    });
    const text = JSON.stringify(res.body);
    for (const secret of ['secret', VALID_P256DH, VALID_AUTH, 'Mozilla', hashOf(endpointB)]) {
      expect(text).not.toContain(secret);
    }
  });

  it.each([
    [
      'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36',
      'Chrome en Android',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
      'iPhone',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36 Edg/149.0.0.0',
      'Edge en Windows',
    ],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Firefox en Linux'],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
      'Safari en Mac',
    ],
    ['algo-raro/1.0', 'Dispositivo desconocido'],
  ])('nombra el dispositivo según el user agent (%#)', async (ua, label) => {
    const t = await login();
    await request(app).post(SUBS).set(auth(t)).set('User-Agent', ua).send(subscription());
    expect((await listDevices(t)).body.data[0].label).toBe(label);
  });

  it('muestra la última entrega y funciona aunque el server no tenga VAPID', async () => {
    const t = await login();
    await subscribe(t);
    await request(app).post('/api/v1/notifications/test').set(auth(t));
    const res = await request(unconfigured).get(SUBS).set(auth(t));
    expect(res.status).toBe(200);
    expect(res.body.data[0].lastSuccessAt).toEqual(expect.any(String));
  });
});

describe('DELETE /api/v1/notifications/subscriptions/:id', () => {
  it('quita un dispositivo propio (204) y después responde 404', async () => {
    const t = await login();
    const id = (await subscribe(t)).body.data.id as string;
    await subscribe(t, subscription(endpointB));
    expect((await request(app).delete(`${SUBS}/${id}`).set(auth(t))).status).toBe(204);
    expect((await rows()).map((row) => row.endpoint)).toEqual([endpointB]);
    expect((await request(app).delete(`${SUBS}/${id}`).set(auth(t))).status).toBe(404);
  });

  it('el id de otro usuario da 404 igual que uno inexistente, sin borrar nada', async () => {
    const ana = await login();
    const beto = await login('beto@example.com');
    const id = (await subscribe(beto, subscription(endpointB))).body.data.id as string;
    const foreign = await request(app).delete(`${SUBS}/${id}`).set(auth(ana));
    const missing = await request(app).delete(`${SUBS}/${randomUUID()}`).set(auth(ana));
    expect(foreign.status).toBe(404);
    expect(foreign.body).toEqual(missing.body);
    expect(await rows()).toHaveLength(1);
  });

  it('un id que no es UUID → 400', async () => {
    const t = await login();
    const res = await request(app).delete(`${SUBS}/no-es-un-id`).set(auth(t));
    expect(res.status).toBe(400);
  });
});
