import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { healthResponseSchema } from '@hub/shared';
import { createApp } from '../app';
import { closeDb } from '../config/db';

afterAll(closeDb);

describe('GET /api/v1/health', () => {
  it('con DB arriba → 200 ok/up', async () => {
    const res = await request(createApp()).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(healthResponseSchema.parse(res.body).data).toEqual({ status: 'ok', db: 'up' });
  });

  it('con DB caída → 503 degraded/down', async () => {
    const res = await request(createApp({ pingDb: async () => false })).get('/api/v1/health');
    expect(res.status).toBe(503);
    expect(healthResponseSchema.parse(res.body).data).toEqual({ status: 'degraded', db: 'down' });
  });
});
