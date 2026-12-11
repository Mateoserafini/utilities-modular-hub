import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiErrorSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb } from '../../../config/db';
import { resetDb } from '../../../test/db';
import {
  cookieValue,
  refreshCookieFrom,
  register,
  validRegistration,
} from '../../../test/auth-helpers';

// Punto de intercalado determinista: corre justo antes de que el refresh intente revocar.
const hooks = vi.hoisted(() => ({ beforeRevoke: undefined as (() => Promise<void>) | undefined }));

vi.mock('../auth.repository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../auth.repository')>();
  return {
    ...actual,
    revokeRefreshToken: async (...args: Parameters<typeof actual.revokeRefreshToken>) => {
      const hook = hooks.beforeRevoke;
      hooks.beforeRevoke = undefined;
      if (hook) await hook();
      return actual.revokeRefreshToken(...args);
    },
  };
});

const app = createApp();

beforeEach(resetDb);
afterEach(() => {
  hooks.beforeRevoke = undefined;
  vi.restoreAllMocks();
});
afterAll(closeDb);

const refresh = (token: string) =>
  request(app).post('/api/v1/auth/refresh').set('Cookie', `refresh_token=${token}`);
const logout = (token: string) =>
  request(app).post('/api/v1/auth/logout').set('Cookie', `refresh_token=${token}`);

describe('logout y refresh del mismo token a la vez', () => {
  it('el refresh responde 401 y las demás sesiones del usuario siguen abiertas', async () => {
    const closing = cookieValue(refreshCookieFrom(await register(app))!);
    const other = cookieValue(
      refreshCookieFrom(
        await request(app)
          .post('/api/v1/auth/login')
          .send({ email: validRegistration.email, password: validRegistration.password }),
      )!,
    );
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // El logout borra la fila después de que el refresh la encontró y antes de revocarla.
    hooks.beforeRevoke = async () => {
      expect((await logout(closing)).status).toBe(204);
    };
    const res = await refresh(closing);

    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    expect((await refresh(other)).status).toBe(200);
    expect(warn.mock.calls.flat().join(' ')).not.toMatch(/reuse_detected/);
  });

  it('un token rotado reusado fuera de la ventana sigue cerrando todas las sesiones', async () => {
    const original = cookieValue(refreshCookieFrom(await register(app))!);
    const rotated = cookieValue(refreshCookieFrom(await refresh(original))!);
    const other = cookieValue(
      refreshCookieFrom(
        await request(app)
          .post('/api/v1/auth/login')
          .send({ email: validRegistration.email, password: validRegistration.password }),
      )!,
    );
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31_000 });
    try {
      expect((await refresh(original)).status).toBe(401);
    } finally {
      vi.useRealTimers();
    }
    expect(warn.mock.calls.flat().join(' ')).toMatch(/reuse_detected/);
    expect((await refresh(rotated)).status).toBe(401);
    expect((await refresh(other)).status).toBe(401);
  });
});
