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

/** Segundos de epoch en que vence: `ttlSeconds` desde `now`, sin pasar de `cap` (cuentas demo, CU-19). */
function expirationSeconds(ttlSeconds: number, cap: Date | undefined, now: Date): number {
  const exp = Math.floor(now.getTime() / 1000) + ttlSeconds;
  return cap ? Math.min(exp, Math.floor(cap.getTime() / 1000)) : exp;
}

async function sign(
  kind: TokenKind,
  userId: string,
  ttlSeconds: number,
  cap: Date | undefined,
  now: Date,
): Promise<string> {
  return new SignJWT({ typ: kind })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setJti(randomUUID())
    .setIssuedAt(Math.floor(now.getTime() / 1000))
    .setExpirationTime(expirationSeconds(ttlSeconds, cap, now))
    .sign(secretFor(kind));
}

async function verify(kind: TokenKind, token: string): Promise<string> {
  const { payload } = await jwtVerify(token, secretFor(kind), { algorithms: ['HS256'] });
  if (payload.typ !== kind || typeof payload.sub !== 'string') {
    throw new Error('Tipo de token inválido');
  }
  return payload.sub;
}

export function signAccessToken(
  userId: string,
  cap?: Date,
  now: Date = new Date(),
): Promise<string> {
  return sign('access', userId, ACCESS_TOKEN_TTL_SECONDS, cap, now);
}

export function verifyAccessToken(token: string): Promise<string> {
  return verify('access', token);
}

export async function signRefreshToken(
  userId: string,
  cap?: Date,
  now: Date = new Date(),
): Promise<{ token: string; expiresAt: Date }> {
  const token = await sign('refresh', userId, REFRESH_TOKEN_TTL_SECONDS, cap, now);
  const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * 1000);
  return { token, expiresAt: cap && cap < expiresAt ? cap : expiresAt };
}

export function verifyRefreshToken(token: string): Promise<string> {
  return verify('refresh', token);
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
