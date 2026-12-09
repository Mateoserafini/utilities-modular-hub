import { createHash, randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { getEnv } from '../../config/env';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

const encoder = new TextEncoder();

type TokenKind = 'access' | 'refresh';

function secretFor(kind: TokenKind): Uint8Array {
  const env = getEnv();
  return encoder.encode(kind === 'access' ? env.JWT_ACCESS_SECRET : env.JWT_REFRESH_SECRET);
}

async function sign(kind: TokenKind, userId: string, ttlSeconds: number): Promise<string> {
  return new SignJWT({ typ: kind })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(secretFor(kind));
}

async function verify(kind: TokenKind, token: string): Promise<string> {
  const { payload } = await jwtVerify(token, secretFor(kind), { algorithms: ['HS256'] });
  if (payload.typ !== kind || typeof payload.sub !== 'string') {
    throw new Error('Tipo de token inválido');
  }
  return payload.sub;
}

export function signAccessToken(userId: string): Promise<string> {
  return sign('access', userId, ACCESS_TOKEN_TTL_SECONDS);
}

export function verifyAccessToken(token: string): Promise<string> {
  return verify('access', token);
}

export async function signRefreshToken(
  userId: string,
): Promise<{ token: string; expiresAt: Date }> {
  const token = await sign('refresh', userId, REFRESH_TOKEN_TTL_SECONDS);
  return { token, expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000) };
}

export function verifyRefreshToken(token: string): Promise<string> {
  return verify('refresh', token);
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
