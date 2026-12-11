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
