import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { getEnv } from '../../../config/env';
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../tokens';
import { hashPassword, verifyPassword } from '../password';

const userId = '7d1c8c2e-1f3a-4b1e-9a55-2b8f0c1d2e3f';

describe('tokens', () => {
  it('firma y verifica un access token con el userId en sub', async () => {
    const token = await signAccessToken(userId);
    await expect(verifyAccessToken(token)).resolves.toBe(userId);
  });

  it('rechaza un access token manipulado', async () => {
    const token = await signAccessToken(userId);
    await expect(verifyAccessToken(`${token}x`)).rejects.toMatchObject({
      code: 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
    });
  });

  it('no acepta un refresh token como access token', async () => {
    const { token } = await signRefreshToken(userId);
    await expect(verifyAccessToken(token)).rejects.toMatchObject({
      code: 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
    });
  });

  it('dos refresh tokens del mismo usuario son distintos y ambos verifican', async () => {
    const a = await signRefreshToken(userId);
    const b = await signRefreshToken(userId);
    expect(a.token).not.toBe(b.token);
    await expect(verifyRefreshToken(a.token)).resolves.toBe(userId);
    await expect(verifyRefreshToken(b.token)).resolves.toBe(userId);
  });

  it('el refresh token vence a los 30 días desde su emisión', async () => {
    const before = Date.now();
    const { expiresAt } = await signRefreshToken(userId);
    const after = Date.now();
    const ttl = 30 * 86_400_000;
    expect(expiresAt.getTime()).toBeGreaterThanOrEqual(before + ttl);
    expect(expiresAt.getTime()).toBeLessThanOrEqual(after + ttl);
  });

  it('no acepta un access token como refresh token', async () => {
    await expect(verifyRefreshToken(await signAccessToken(userId))).rejects.toMatchObject({
      code: 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
    });
  });

  it('rechaza un access token vencido', async () => {
    const expired = await new SignJWT({ typ: 'access' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('-1m')
      .sign(new TextEncoder().encode(getEnv().JWT_ACCESS_SECRET));
    await expect(verifyAccessToken(expired)).rejects.toMatchObject({ code: 'ERR_JWT_EXPIRED' });
  });

  it('rechaza un access token firmado con otro secreto', async () => {
    const forged = await new SignJWT({ typ: 'access' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('otro-secreto-de-al-menos-32-caracteres-xx'));
    await expect(verifyAccessToken(forged)).rejects.toMatchObject({
      code: 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
    });
  });

  it('hashToken es SHA-256 hex determinístico', () => {
    expect(hashToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('password', () => {
  it('hashea con bcrypt cost 12 y verifica', async () => {
    const hash = await hashPassword('secreta123');
    expect(hash).toMatch(/^\$2[aby]\$12\$/);
    await expect(verifyPassword('secreta123', hash)).resolves.toBe(true);
    await expect(verifyPassword('otra', hash)).resolves.toBe(false);
  });
});
