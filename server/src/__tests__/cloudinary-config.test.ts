import request from 'supertest';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { apiErrorSchema, authResponseSchema, healthResponseSchema } from '@hub/shared';

// Reproduce el incidente de la sesión 3: el valor se cargó con el prefijo `CLOUDINARY_URL=`.
const BROKEN_URL = 'CLOUDINARY_URL=cloudinary://key:S3cr3tValue@demo';

afterEach(() => {
  delete process.env.CLOUDINARY_URL;
  vi.restoreAllMocks();
});

afterAll(async () => {
  const { closeDb } = await import('../config/db');
  await closeDb();
});

describe('CLOUDINARY_URL inválida', () => {
  it('la API sigue sana y solo la subida de fotos queda sin configurar', async () => {
    process.env.CLOUDINARY_URL = BROKEN_URL;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.resetModules();
    const { createApp } = await import('../app');
    const { resetDb } = await import('../test/db');
    const { register } = await import('../test/auth-helpers');
    await resetDb();

    const app = createApp();
    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(healthResponseSchema.parse(health.body).data).toEqual({ status: 'ok', db: 'up' });

    const token = authResponseSchema.parse((await register(app)).body).data.accessToken;
    const res = await request(app)
      .post('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('avatar', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), {
        filename: 'yo.png',
        contentType: 'image/png',
      });
    expect(res.status).toBe(503);
    expect(apiErrorSchema.parse(res.body).error.message).toBe(
      'La subida de fotos no está configurada.',
    );

    const logged = warn.mock.calls.flat().join(' ');
    expect(logged).toMatch(/CLOUDINARY_URL/);
    expect(logged).not.toContain('S3cr3tValue');
  });
});
