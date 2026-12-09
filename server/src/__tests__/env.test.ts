import { describe, expect, it } from 'vitest';
import { parseEnv } from '../config/env';

const valid = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgres://hub:hub@localhost:5433/hub_test',
  CORS_ALLOWED_ORIGINS: 'http://localhost:5173, http://localhost:4173',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
};

describe('parseEnv', () => {
  it('parsea y separa los orígenes por coma', () => {
    const env = parseEnv(valid);
    expect(env.CORS_ALLOWED_ORIGINS).toEqual(['http://localhost:5173', 'http://localhost:4173']);
    expect(env.PORT).toBe(3000);
  });

  it('falla sin DATABASE_URL', () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });

  it('falla si un secreto JWT es corto', () => {
    expect(() => parseEnv({ ...valid, JWT_ACCESS_SECRET: 'corto' })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('falla si algún origen no es URL', () => {
    expect(() => parseEnv({ ...valid, CORS_ALLOWED_ORIGINS: 'nope' })).toThrow(
      /CORS_ALLOWED_ORIGINS/,
    );
  });
});
