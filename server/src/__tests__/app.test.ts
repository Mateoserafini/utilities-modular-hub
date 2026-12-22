import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { apiErrorSchema } from '@hub/shared';
import { createApp } from '../app';

const app = createApp();

describe('createApp', () => {
  it('ruta desconocida → 404 con formato estándar', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('NOT_FOUND');
  });

  it('JSON malformado → 400 INVALID_JSON', async () => {
    const res = await request(app)
      .post('/api/v1/__echo')
      .set('Content-Type', 'application/json')
      .send('{"a":');
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('INVALID_JSON');
  });

  it('body > 100kb → 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await request(app)
      .post('/api/v1/__echo')
      .send({ big: 'x'.repeat(101 * 1024) });
    expect(res.status).toBe(413);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('body válido llega al handler', async () => {
    const res = await request(app).post('/api/v1/__echo').send({ a: 1 });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { a: 1 } });
  });

  it('la ruta de prueba /__echo no existe en Vercel aunque NODE_ENV sea test', async () => {
    vi.stubEnv('VERCEL', '1');
    try {
      const res = await request(createApp()).post('/api/v1/__echo').send({ a: 1 });
      expect(res.status).toBe(404);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('origen permitido recibe ACAO', async () => {
    const res = await request(app).get('/api/v1/nope').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('rechaza con 403 un pedido desde un origen no permitido, sin llegar al handler', async () => {
    const res = await request(app)
      .post('/api/v1/__echo')
      .set('Origin', 'https://evil.example')
      .send({ a: 1 });
    expect(res.status).toBe(403);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.body).toEqual({
      error: { code: 'FORBIDDEN_ORIGIN', message: 'Origen no permitido.', details: [] },
    });
  });

  it('rechaza un origen con otro puerto o un dominio que solo empieza igual', async () => {
    for (const origin of ['http://localhost:5174', 'http://localhost:5173.evil.example']) {
      const res = await request(app).post('/api/v1/__echo').set('Origin', origin).send({ a: 1 });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN_ORIGIN');
    }
  });

  it('acepta un pedido del mismo origen que el host aunque no esté en la lista', async () => {
    const res = await request(app)
      .post('/api/v1/__echo')
      .set('Host', 'hub.example')
      .set('X-Forwarded-Proto', 'https')
      .set('Origin', 'https://hub.example')
      .send({ a: 1 });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { a: 1 } });
  });

  it('deja pasar el preflight de un origen permitido', async () => {
    const res = await request(app)
      .options('/api/v1/__echo')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('rechaza Origin null', async () => {
    const res = await request(app).post('/api/v1/__echo').set('Origin', 'null').send({ a: 1 });
    expect(res.status).toBe(403);
  });

  it('rechaza el mismo host con otro esquema', async () => {
    const res = await request(app)
      .post('/api/v1/__echo')
      .set('Host', 'hub.example')
      .set('X-Forwarded-Proto', 'http')
      .set('Origin', 'https://hub.example')
      .send({ a: 1 });
    expect(res.status).toBe(403);
  });

  it('sin X-Forwarded-Proto, el propio origen se arma con el protocolo de la conexión', async () => {
    const ok = await request(app)
      .post('/api/v1/__echo')
      .set('Host', 'hub.example')
      .set('Origin', 'http://hub.example')
      .send({ a: 1 });
    expect(ok.status).toBe(200);
    const rejected = await request(app)
      .post('/api/v1/__echo')
      .set('Host', 'hub.example')
      .set('Origin', 'https://hub.example')
      .send({ a: 1 });
    expect(rejected.status).toBe(403);
  });

  it('acepta pedidos sin header Origin', async () => {
    const res = await request(app).post('/api/v1/__echo').send({ a: 1 });
    expect(res.status).toBe(200);
  });

  it('aplica headers de helmet', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('no expone el header X-Powered-By', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
