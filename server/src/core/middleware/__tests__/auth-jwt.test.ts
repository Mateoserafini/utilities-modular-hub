import express from 'express';
import { SignJWT } from 'jose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { apiErrorSchema } from '@hub/shared';
import { getEnv } from '../../../config/env';
import { signAccessToken, signRefreshToken } from '../../../modules/auth/tokens';
import { errorHandler } from '../error-handler';
import { getUserId, requireAuth } from '../auth-jwt';

const userId = '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f';

const app = express();
app.get('/private', requireAuth, (req, res) => {
  res.json({ data: { userId: getUserId(req) } });
});
app.use(errorHandler);

describe('requireAuth', () => {
  it('sin header Authorization → 401 UNAUTHORIZED', async () => {
    const res = await request(app).get('/private');
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
  });

  it('esquema distinto de Bearer → 401', async () => {
    const token = await signAccessToken(userId);
    const res = await request(app).get('/private').set('Authorization', `Basic ${token}`);
    expect(res.status).toBe(401);
  });

  it('token inválido → 401', async () => {
    const res = await request(app).get('/private').set('Authorization', 'Bearer basura');
    expect(res.status).toBe(401);
  });

  it('Bearer sin token → 401 UNAUTHORIZED', async () => {
    const res = await request(app).get('/private').set('Authorization', 'Bearer ');
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
  });

  it('access token vencido → 401 UNAUTHORIZED', async () => {
    const expired = await new SignJWT({ typ: 'access' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('-1m')
      .sign(new TextEncoder().encode(getEnv().JWT_ACCESS_SECRET));
    const res = await request(app).get('/private').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('UNAUTHORIZED');
  });

  it('un refresh token no sirve como access → 401', async () => {
    const { token } = await signRefreshToken(userId);
    const res = await request(app).get('/private').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it('access token válido → expone el userId del JWT', async () => {
    const token = await signAccessToken(userId);
    const res = await request(app).get('/private').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { userId } });
  });
});
