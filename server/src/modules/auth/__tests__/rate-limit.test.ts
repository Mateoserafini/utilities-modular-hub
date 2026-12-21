import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiErrorSchema, authResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { resetDb } from '../../../test/db';
import { validRegistration } from '../../../test/auth-helpers';
import type { MailMessage, Mailer } from '../mailer';

beforeEach(resetDb);
afterAll(closeDb);

const badLogin = (app: ReturnType<typeof createApp>) =>
  request(app).post('/api/v1/auth/login').send({ email: 'x@example.com', password: 'nope' });

describe('si falla la base del limitador', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function setup() {
    const sent: MailMessage[] = [];
    const mailer: Mailer = async (message) => {
      sent.push(message);
    };
    const app = createApp({ mailer });
    const reg = await request(app).post('/api/v1/auth/register').send(validRegistration);
    const { data } = authResponseSchema.parse(reg.body);
    sent.length = 0;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(getDb(), 'execute').mockRejectedValue(new Error('db caída con ana@example.com'));
    return { app, sent, warn, error, accessToken: data.accessToken };
  }

  const loggedEvents = (spy: { mock: { calls: unknown[][] } }) =>
    spy.mock.calls.map(([line]) => JSON.parse(String(line)) as unknown);

  it('reenviar verificación responde 503 sin mandar el mail y loguea sin datos personales', async () => {
    const { app, sent, warn, error, accessToken } = await setup();
    const res = await request(app)
      .post('/api/v1/auth/resend-verification')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(503);
    expect(apiErrorSchema.parse(res.body).error).toMatchObject({
      code: 'SERVICE_UNAVAILABLE',
      message: 'No se pudo procesar el pedido. Probá de nuevo en unos minutos.',
    });
    expect(sent).toHaveLength(0);
    expect(loggedEvents(warn)).toEqual([{ event: 'auth.rate_limit.store_error', name: 'resend' }]);
    expect(JSON.stringify([warn.mock.calls, error.mock.calls])).not.toContain('ana@example.com');
  });

  it('el límite por usuario también corta: 503 sin mail', async () => {
    const { app, sent, accessToken } = await setup();
    const real = getDb().execute as unknown as ReturnType<typeof vi.fn>;
    // El límite por IP ('resend') pasa; falla solo el contador por usuario.
    let calls = 0;
    real.mockImplementation(async () => {
      if (++calls === 1) return { rows: [{ hits: 1, reset_at: new Date(Date.now() + 60_000) }] };
      throw new Error('db caída');
    });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(Date.now() + 61_000));
    try {
      const res = await request(app)
        .post('/api/v1/auth/resend-verification')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(res.status).toBe(503);
      expect(sent).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('login sigue funcionando y deja el log de la falla', async () => {
    const { app, warn } = await setup();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: validRegistration.email, password: validRegistration.password });
    expect(res.status).toBe(200);
    expect(loggedEvents(warn)).toEqual([{ event: 'auth.rate_limit.store_error', name: 'login' }]);
  });

  it('al dejar pasar, la librería no loguea errores de validación', async () => {
    const { app } = await setup();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...validRegistration, email: 'otra@example.com' });
    expect(res.status).toBe(201);
    expect(error.mock.calls.flat().join(' ')).not.toMatch(/ERR_ERL/);
  });
});

describe('rate limiting de auth', () => {
  it('superado el máximo, login responde 429 RATE_LIMITED con formato estándar', async () => {
    const app = createApp({ authRateLimitMax: 2 });
    expect((await badLogin(app)).status).toBe(401);
    expect((await badLogin(app)).status).toBe(401);
    const res = await badLogin(app);
    expect(res.status).toBe(429);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('RATE_LIMITED');
  });

  it('/auth/register también tiene límite: la tercera llamada responde 429 RATE_LIMITED', async () => {
    const app = createApp({ authRateLimitMax: 2 });
    const post = () => request(app).post('/api/v1/auth/register').send({});
    expect((await post()).status).toBe(400);
    expect((await post()).status).toBe(400);
    const res = await post();
    expect(res.status).toBe(429);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('RATE_LIMITED');
  });

  it('el contador vive en la DB: dos instancias de la app lo comparten', async () => {
    const first = createApp({ authRateLimitMax: 2 });
    const second = createApp({ authRateLimitMax: 2 });
    await badLogin(first);
    await badLogin(first);
    expect((await badLogin(second)).status).toBe(429);
  });

  it('cada ruta tiene su propio contador', async () => {
    const app = createApp({ authRateLimitMax: 1 });
    await badLogin(app);
    expect((await badLogin(app)).status).toBe(429);
    expect((await request(app).post('/api/v1/auth/refresh')).status).toBe(401);
  });

  it('las rutas no auth no tienen ese límite', async () => {
    const app = createApp({ authRateLimitMax: 1, pingDb: async () => true });
    await request(app).get('/api/v1/health');
    expect((await request(app).get('/api/v1/health')).status).toBe(200);
  });

  it('refresh tolera 10 veces más pedidos que login (se llama en cada carga de página)', async () => {
    const app = createApp({ authRateLimitMax: 2 });
    for (let i = 0; i < 20; i++) {
      expect((await request(app).post('/api/v1/auth/refresh')).status).toBe(401);
    }
    expect((await request(app).post('/api/v1/auth/refresh')).status).toBe(429);
  });

  it('/auth/google aplica límite por IP (429) y es fail-open junto con /auth/refresh ante falla del limitador (TST-053)', async () => {
    const app = createApp({
      authRateLimitMax: 1,
      googleVerifier: async () => {
        throw new Error('bad');
      },
    });
    expect((await request(app).post('/api/v1/auth/google').send({ idToken: 'x' })).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/google').send({ idToken: 'x' })).status).toBe(429);

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const spy = vi.spyOn(getDb(), 'execute').mockRejectedValue(new Error('db down'));
    try {
      expect((await request(app).post('/api/v1/auth/google').send({ idToken: 'x' })).status).toBe(401);
      expect((await request(app).post('/api/v1/auth/refresh')).status).toBe(401);
      expect(warn).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
      vi.restoreAllMocks();
    }
  });
});
