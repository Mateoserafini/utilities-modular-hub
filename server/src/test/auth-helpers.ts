import request from 'supertest';
import type { Express } from 'express';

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

export async function register(app: Express, overrides: Partial<typeof validRegistration> = {}) {
  return request(app)
    .post('/api/v1/auth/register')
    .send({ ...validRegistration, ...overrides });
}
