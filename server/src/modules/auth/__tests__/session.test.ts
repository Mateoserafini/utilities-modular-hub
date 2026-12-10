import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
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
import { signAccessToken, signRefreshToken, verifyAccessToken } from '../tokens';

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

    const again = await refresh(original);
    expect(again.status).toBe(401);
  });

  it('reusar un refresh ya rotado revoca toda la familia de sesiones', async () => {
    const original = await registeredRefreshToken();
    const rotated = cookieValue(refreshCookieFrom(await refresh(original))!);
    expect((await refresh(original)).status).toBe(401);
    const res = await refresh(rotated);
    expect(res.status).toBe(401);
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

  it('refresh vencido en DB → 401', async () => {
    const token = await registeredRefreshToken();
    await getDb()
      .update(refreshTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await refresh(token)).status).toBe(401);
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

  it('sin cookie también responde 204', async () => {
    expect((await request(app).post('/api/v1/auth/logout')).status).toBe(204);
  });
});
