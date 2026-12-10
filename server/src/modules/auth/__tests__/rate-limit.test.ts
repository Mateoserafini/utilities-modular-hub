import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { apiErrorSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb } from '../../../config/db';
import { resetDb } from '../../../test/db';

beforeEach(resetDb);
afterAll(closeDb);

const badLogin = (app: ReturnType<typeof createApp>) =>
  request(app).post('/api/v1/auth/login').send({ email: 'x@example.com', password: 'nope' });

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
});
