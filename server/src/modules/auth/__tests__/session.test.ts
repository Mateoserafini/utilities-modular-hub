import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiErrorSchema, authResponseSchema } from '@hub/shared';
import { createApp } from '../../../app';
import { closeDb, getDb } from '../../../config/db';
import { refreshTokens } from '../../../db/schema';
import { resetDb } from '../../../test/db';
import {
  cookieValue,
  refreshCookieFrom,
  register,
  validRegistration,
} from '../../../test/auth-helpers';
import { eq } from 'drizzle-orm';
import { hashToken, signAccessToken, signRefreshToken, verifyAccessToken } from '../tokens';

const app = createApp();

beforeEach(resetDb);
afterAll(closeDb);

const login = (email: string, password: string) =>
  request(app).post('/api/v1/auth/login').send({ email, password });

const refresh = (token?: string) => {
  const req = request(app).post('/api/v1/auth/refresh');
  return token ? req.set('Cookie', `refresh_token=${token}`) : req;
};

async function registeredRefreshToken(): Promise<string> {
  return cookieValue(refreshCookieFrom(await register(app))!);
}

describe('POST /api/v1/auth/login', () => {
  it('credenciales válidas → 200 con user, accessToken y cookie de refresh', async () => {
    const reg = await register(app);
    const userId = authResponseSchema.parse(reg.body).data.user.id;
    const res = await login(' ANA@example.com', validRegistration.password);
    expect(res.status).toBe(200);
    const { data } = authResponseSchema.parse(res.body);
    expect(data.user.id).toBe(userId);
    await expect(verifyAccessToken(data.accessToken)).resolves.toBe(userId);
    expect(refreshCookieFrom(res)).toMatch(/HttpOnly/i);
  });

  it('contraseña incorrecta → 401 con mensaje genérico', async () => {
    await register(app);
    const res = await login(validRegistration.email, 'incorrecta1');
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    expect(apiErrorSchema.parse(res.body).error.message).toBe('Email o contraseña incorrectos.');
  });

  it('email inexistente → mismo 401 y mismo mensaje que contraseña incorrecta', async () => {
    await register(app);
    const wrongPass = await login(validRegistration.email, 'incorrecta1');
    const noUser = await login('nadie@example.com', 'incorrecta1');
    expect(noUser.status).toBe(401);
    expect(noUser.body).toEqual(wrongPass.body);
  });

  it('body inválido → 400', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'x' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/v1/auth/refresh', () => {
  it('rota: devuelve accessToken nuevo, cookie nueva y revoca la anterior', async () => {
    const original = await registeredRefreshToken();
    const res = await refresh(original);
    expect(res.status).toBe(200);
    expect(authResponseSchema.parse(res.body).data.accessToken).toBeTruthy();
    const rotated = cookieValue(refreshCookieFrom(res)!);
    expect(rotated).not.toBe(original);

    // La anterior queda revocada: pasada la ventana de gracia ya no sirve.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31_000 });
    try {
      expect((await refresh(original)).status).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reusar un refresh rotado hace más de 30 s revoca toda la familia de sesiones', async () => {
    const original = await registeredRefreshToken();
    const rotated = cookieValue(refreshCookieFrom(await refresh(original))!);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31_000 });
    try {
      expect((await refresh(original)).status).toBe(401);
      expect((await refresh(rotated)).status).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });

  it('reusar un refresh rotado hace menos de 30 s emite una sesión nueva sin cerrar las demás', async () => {
    const original = await registeredRefreshToken();
    const rotated = cookieValue(refreshCookieFrom(await refresh(original))!);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 29_000 });
    try {
      const again = await refresh(original);
      expect(again.status).toBe(200);
      expect(authResponseSchema.parse(again.body).data.accessToken).toBeTruthy();
      const graceToken = cookieValue(refreshCookieFrom(again)!);
      expect(graceToken).not.toBe(original);
      expect(graceToken).not.toBe(rotated);
      expect((await refresh(rotated)).status).toBe(200);
      expect((await refresh(graceToken)).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it('la ventana de gracia acepta a los 29 999 ms y rechaza a los 30 000 ms', async () => {
    const start = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now: start });
    try {
      const first = await registeredRefreshToken();
      await refresh(first);
      vi.setSystemTime(start + 29_999);
      expect((await refresh(first)).status).toBe(200);

      await resetDb();
      vi.setSystemTime(start);
      const second = await registeredRefreshToken();
      await refresh(second);
      vi.setSystemTime(start + 30_000);
      expect((await refresh(second)).status).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });

  it('dos refresh simultáneos con el mismo token reciben sesión los dos', async () => {
    const original = await registeredRefreshToken();
    const [a, b] = await Promise.all([refresh(original), refresh(original)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const tokens = [a, b].map((res) => cookieValue(refreshCookieFrom(res)!));
    expect(tokens[0]).not.toBe(tokens[1]);
    for (const token of tokens) expect((await refresh(token)).status).toBe(200);
  });

  it('reusar dentro de la ventana deja un aviso con el usuario y sin el token', async () => {
    const reg = await register(app);
    const userId = authResponseSchema.parse(reg.body).data.user.id;
    const original = cookieValue(refreshCookieFrom(reg)!);
    const rotated = cookieValue(refreshCookieFrom(await refresh(original))!);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect((await refresh(original)).status).toBe(200);
      const events = warn.mock.calls.map((call) => JSON.parse(String(call[0])) as unknown);
      expect(events).toEqual([{ event: 'auth.refresh.grace_reuse', userId }]);
      const logged = warn.mock.calls.flat().join(' ');
      expect(logged).not.toContain(original);
      expect(logged).not.toContain(rotated);
    } finally {
      warn.mockRestore();
    }
  });

  it('un reuso fuera de la ventana deja un aviso de robo con el usuario y sin el token', async () => {
    const reg = await register(app);
    const userId = authResponseSchema.parse(reg.body).data.user.id;
    const original = cookieValue(refreshCookieFrom(reg)!);
    await refresh(original);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31_000 });
    try {
      expect((await refresh(original)).status).toBe(401);
      const events = warn.mock.calls.map((call) => JSON.parse(String(call[0])) as unknown);
      expect(events).toEqual([{ event: 'auth.refresh.reuse_detected', userId }]);
      expect(warn.mock.calls.flat().join(' ')).not.toContain(original);
    } finally {
      vi.useRealTimers();
      warn.mockRestore();
    }
  });

  it('un refresh normal no deja avisos', async () => {
    const token = await registeredRefreshToken();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect((await refresh(token)).status).toBe(200);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('un token rotado y vencido reusado dentro de la ventana → 401 sin cerrar las demás sesiones', async () => {
    const original = await registeredRefreshToken();
    const rotated = cookieValue(refreshCookieFrom(await refresh(original))!);
    await getDb()
      .update(refreshTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(refreshTokens.tokenHash, hashToken(original)));
    const res = await refresh(original);
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
    expect((await refresh(rotated)).status).toBe(200);
  });

  it('sin cookie → 401', async () => {
    const res = await refresh();
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
  });

  it('cookie con basura → 401', async () => {
    expect((await refresh('basura')).status).toBe(401);
  });

  it('un refresh firmado pero nunca guardado → 401', async () => {
    const userId = authResponseSchema.parse((await register(app)).body).data.user.id;
    const { token } = await signRefreshToken(userId);
    const res = await refresh(token);
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
  });

  it('un access token usado como cookie de refresh → 401', async () => {
    const userId = authResponseSchema.parse((await register(app)).body).data.user.id;
    const res = await refresh(await signAccessToken(userId));
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
  });

  it('refresh vencido en DB → 401 y limpia la cookie', async () => {
    const token = await registeredRefreshToken();
    await getDb()
      .update(refreshTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) });
    const res = await refresh(token);
    expect(res.status).toBe(401);
    expect(refreshCookieFrom(res)).toMatch(/refresh_token=;/);
  });

  it('ante un error 500 transitorio de DB conserva la cookie refresh_token (MED-02)', async () => {
    const token = await registeredRefreshToken();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const spy = vi.spyOn(getDb(), 'select').mockImplementationOnce(() => {
      throw new Error('transient db error');
    });
    try {
      const res = await refresh(token);
      expect(res.status).toBe(500);
      expect(refreshCookieFrom(res)).toBeUndefined();
    } finally {
      spy.mockRestore();
      vi.restoreAllMocks();
    }
    // Con la DB de vuelta, la misma cookie sigue sirviendo.
    expect((await refresh(token)).status).toBe(200);
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('revoca el refresh actual, limpia la cookie y responde 204', async () => {
    const token = await registeredRefreshToken();
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', `refresh_token=${token}`);
    expect(res.status).toBe(204);
    expect(refreshCookieFrom(res)).toMatch(/refresh_token=;/);
    expect((await refresh(token)).status).toBe(401);
  });

  it('cerrar una sesión no cierra la otra del mismo usuario', async () => {
    const first = cookieValue(refreshCookieFrom(await register(app))!);
    const second = cookieValue(
      refreshCookieFrom(await login(validRegistration.email, validRegistration.password))!,
    );
    await request(app).post('/api/v1/auth/logout').set('Cookie', `refresh_token=${first}`);
    expect((await refresh(second)).status).toBe(200);
    expect((await refresh(first)).status).toBe(401);
  });

  it('un refresh cerrado con logout no se acepta ni dentro de la ventana de gracia', async () => {
    const original = await registeredRefreshToken();
    const rotated = cookieValue(refreshCookieFrom(await refresh(original))!);
    await request(app).post('/api/v1/auth/logout').set('Cookie', `refresh_token=${rotated}`);
    expect((await refresh(rotated)).status).toBe(401);
  });

  it('tras detectar un reuso fuera de la ventana, ningún token de la familia vuelve a servir', async () => {
    const original = await registeredRefreshToken();
    const rotated = cookieValue(refreshCookieFrom(await refresh(original))!);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31_000 });
    try {
      expect((await refresh(original)).status).toBe(401);
    } finally {
      vi.useRealTimers();
    }
    // Inmediatamente después, ni el viejo ni el rotado entran por la ventana de gracia.
    expect((await refresh(original)).status).toBe(401);
    expect((await refresh(rotated)).status).toBe(401);
  });

  it('sin cookie también responde 204', async () => {
    expect((await request(app).post('/api/v1/auth/logout')).status).toBe(204);
  });
});
