import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { authResponseSchema } from '@hub/shared';

const original = { NODE_ENV: process.env.NODE_ENV, E2E_HOOKS: process.env.E2E_HOOKS };
let closeDb: (() => Promise<void>) | undefined;

afterEach(async () => {
  await closeDb?.();
  closeDb = undefined;
  process.env.NODE_ENV = original.NODE_ENV;
  if (original.E2E_HOOKS === undefined) delete process.env.E2E_HOOKS;
  else process.env.E2E_HOOKS = original.E2E_HOOKS;
  vi.restoreAllMocks();
});

/** Carga la app con un entorno nuevo: `getEnv()` se cachea por instancia del módulo. */
async function appWith(env: { NODE_ENV: string; E2E_HOOKS?: string }) {
  process.env.NODE_ENV = env.NODE_ENV;
  if (env.E2E_HOOKS === undefined) delete process.env.E2E_HOOKS;
  else process.env.E2E_HOOKS = env.E2E_HOOKS;
  vi.resetModules();
  const { createApp } = await import('../app');
  const db = await import('../config/db');
  const { resetDb } = await import('../test/db');
  closeDb = db.closeDb;
  await resetDb();
  return createApp();
}

const hook = (app: Parameters<typeof request>[0], email: string) =>
  request(app).post('/api/v1/__e2e/verify-email').send({ email });

describe('hook de E2E para verificar el email', () => {
  it('con E2E_HOOKS=1 fuera de producción marca al usuario como verificado (204)', async () => {
    const app = await appWith({ NODE_ENV: 'test', E2E_HOOKS: '1' });
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Ana',
      email: 'ana@example.com',
      password: 'secreta123',
    });
    const { accessToken } = authResponseSchema.parse(reg.body).data;
    const me = () =>
      request(app).get('/api/v1/users/me').set('Authorization', `Bearer ${accessToken}`);
    expect((await me()).status).toBe(403);

    const res = await hook(app, 'ANA@example.com');
    expect(res.status).toBe(204);
    expect((await me()).status).toBe(200);
  });

  it('email desconocido → 404', async () => {
    const app = await appWith({ NODE_ENV: 'test', E2E_HOOKS: '1' });
    expect((await hook(app, 'nadie@example.com')).status).toBe(404);
  });

  it('sin E2E_HOOKS no existe', async () => {
    const app = await appWith({ NODE_ENV: 'test' });
    const res = await hook(app, 'ana@example.com');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('en producción no existe aunque E2E_HOOKS=1', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const app = await appWith({ NODE_ENV: 'production', E2E_HOOKS: '1' });
    const res = await hook(app, 'ana@example.com');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

const resetLinkHook = (app: Parameters<typeof request>[0], email: string) =>
  request(app).post('/api/v1/__e2e/password-reset-link').send({ email });

describe('hook de E2E para el link de recuperación de contraseña', () => {
  it('con E2E_HOOKS=1 emite un token sin enviar mail y sirve para restablecer la contraseña', async () => {
    const app = await appWith({ NODE_ENV: 'test', E2E_HOOKS: '1' });
    await request(app).post('/api/v1/auth/register').send({
      name: 'Ana',
      email: 'ana@example.com',
      password: 'secreta123',
    });
    const res = await resetLinkHook(app, 'ANA@example.com');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { token: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) } });

    const done = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: res.body.data.token, password: 'nueva-clave-456' });
    expect(done.status).toBe(200);
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ana@example.com', password: 'nueva-clave-456' });
    expect(login.status).toBe(200);
  });

  it('email desconocido → 404', async () => {
    const app = await appWith({ NODE_ENV: 'test', E2E_HOOKS: '1' });
    expect((await resetLinkHook(app, 'nadie@example.com')).status).toBe(404);
  });

  it('sin E2E_HOOKS no existe', async () => {
    const app = await appWith({ NODE_ENV: 'test' });
    const res = await resetLinkHook(app, 'ana@example.com');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('en producción no existe aunque E2E_HOOKS=1', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const app = await appWith({ NODE_ENV: 'production', E2E_HOOKS: '1' });
    const res = await resetLinkHook(app, 'ana@example.com');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/e2e-hooks-test';
const tickHook = (app: Parameters<typeof request>[0], body: object) =>
  request(app).post('/api/v1/__e2e/tick').send(body);
const vapidKey = (app: Parameters<typeof request>[0]) =>
  request(app).get('/api/v1/notifications/vapid-public-key');

/** Un usuario verificado con un dispositivo y un recordatorio el 2026-03-10 a las 10:00 (UTC-3). */
async function userWithDueReminder(app: Parameters<typeof request>[0]) {
  const reg = await request(app).post('/api/v1/auth/register').send({
    name: 'Ana',
    email: 'ana@example.com',
    password: 'secreta123',
    timezone: 'America/Argentina/Buenos_Aires',
  });
  const auth = { Authorization: `Bearer ${authResponseSchema.parse(reg.body).data.accessToken}` };
  await hook(app, 'ana@example.com').expect(204);
  await request(app)
    .post('/api/v1/notifications/subscriptions')
    .set(auth)
    .send({
      endpoint: ENDPOINT,
      keys: {
        p256dh: Buffer.alloc(65, 4).toString('base64url'),
        auth: Buffer.alloc(16, 1).toString('base64url'),
      },
    })
    .expect(201);
  await request(app)
    .post('/api/v1/reminders')
    .set(auth)
    .send({ title: 'Regar', date: '2026-03-10', time: '10:00' })
    .expect(201);
}

describe('hook de E2E para correr el despertador', () => {
  // Vacías y no borradas: la carga del archivo de entorno local no pisa lo ya definido.
  const noVapid = () => {
    vi.stubEnv('VAPID_PUBLIC_KEY', '');
    vi.stubEnv('VAPID_PRIVATE_KEY', '');
  };
  afterEach(() => vi.unstubAllEnvs());

  it('con E2E_HOOKS=1 corre el tick real en el instante elegido y devuelve lo enviado a cada suscripción', async () => {
    noVapid();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const app = await appWith({ NODE_ENV: 'test', E2E_HOOKS: '1' });
    await userWithDueReminder(app);
    // Sin claves VAPID, el envío es el de captura.
    expect((await vapidKey(app)).status).toBe(200);

    const early = await tickHook(app, { now: '2026-03-10T12:59:00Z' });
    expect(early.status).toBe(200);
    expect(early.body).toEqual({ data: { sent: [] } });

    const due = await tickHook(app, { now: '2026-03-10T13:00:00Z' });
    expect(due.body.data.sent).toMatchObject([
      {
        endpoint: ENDPOINT,
        payload: { title: 'Recordatorio', body: 'Regar · 10:00', url: '/reminders' },
      },
    ]);
    expect(due.body.data.sent).toHaveLength(1);
    // La captura se vacía en cada tick.
    expect((await tickHook(app, { now: '2026-03-10T13:00:00Z' })).body).toEqual({
      data: { sent: [] },
    });
  });

  it('un instante inválido o ausente → 400', async () => {
    const app = await appWith({ NODE_ENV: 'test', E2E_HOOKS: '1' });
    expect((await tickHook(app, { now: 'mañana' })).status).toBe(400);
    expect((await tickHook(app, {})).status).toBe(400);
  });

  it.each([
    ['sin E2E_HOOKS', { NODE_ENV: 'test' }],
    ['en producción aunque E2E_HOOKS=1', { NODE_ENV: 'production', E2E_HOOKS: '1' }],
  ])('%s no existe el tick ni el envío de captura', async (_label, env) => {
    noVapid();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const app = await appWith(env);
    const res = await tickHook(app, { now: '2026-03-10T13:00:00Z' });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect((await vapidKey(app)).status).toBe(503);
  });

  it('con VERCEL definida la app no arranca con E2E_HOOKS=1', async () => {
    vi.stubEnv('VERCEL', '1');
    await expect(appWith({ NODE_ENV: 'test', E2E_HOOKS: '1' })).rejects.toThrow(/E2E_HOOKS/);
  });
});
