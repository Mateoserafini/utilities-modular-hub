import request from 'supertest';
import { describe, expect, it } from 'vitest';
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

  it('origen permitido recibe ACAO', async () => {
    const res = await request(app).get('/api/v1/nope').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('origen no permitido no recibe ACAO', async () => {
    const res = await request(app).get('/api/v1/nope').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('aplica headers de helmet', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
