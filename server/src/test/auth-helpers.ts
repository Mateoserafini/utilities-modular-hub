import { eq } from 'drizzle-orm';
import request from 'supertest';
import type { Express } from 'express';
import { getDb } from '../config/db';
import { users } from '../db/schema';

export const validRegistration = {
  name: 'Ana Pérez',
  email: 'ana@example.com',
  password: 'secreta123',
  timezone: 'America/Argentina/Buenos_Aires',
};

export function refreshCookieFrom(res: request.Response): string | undefined {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  return raw?.find((c) => c.startsWith('refresh_token='));
}

export function cookieValue(setCookie: string): string {
  return setCookie.split(';')[0]!.slice('refresh_token='.length);
}

/**
 * Registra y, si se creó la cuenta, la deja con el email verificado: los tests de otras
 * features no pasan por el flujo de verificación. La respuesta es la del registro, sin tocar
 * (`emailVerified: false`). Para un usuario sin verificar, llamar al endpoint directamente.
 */
export async function register(app: Express, overrides: Partial<typeof validRegistration> = {}) {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ ...validRegistration, ...overrides });
  const userId: unknown = res.status === 201 ? res.body?.data?.user?.id : undefined;
  if (typeof userId === 'string') {
    await getDb().update(users).set({ emailVerified: true }).where(eq(users.id, userId));
  }
  return res;
}
