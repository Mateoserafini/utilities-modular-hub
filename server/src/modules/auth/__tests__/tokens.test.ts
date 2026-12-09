import { describe, expect, it } from 'vitest';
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
    await expect(verifyAccessToken(`${token}x`)).rejects.toThrow();
  });

  it('no acepta un refresh token como access token', async () => {
    const { token } = await signRefreshToken(userId);
    await expect(verifyAccessToken(token)).rejects.toThrow();
  });

  it('dos refresh tokens del mismo usuario son distintos y vencen en 30 días', async () => {
    const a = await signRefreshToken(userId);
    const b = await signRefreshToken(userId);
    expect(a.token).not.toBe(b.token);
    const days = (a.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThanOrEqual(30);
    await expect(verifyRefreshToken(a.token)).resolves.toBe(userId);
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
