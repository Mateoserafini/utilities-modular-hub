import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../config/env';

const valid = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgres://hub:hub@localhost:5433/hub_test',
  CORS_ALLOWED_ORIGINS: 'http://localhost:5173, http://localhost:4173',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('parseEnv', () => {
  it('parsea y separa los orígenes por coma', () => {
    const env = parseEnv(valid);
    expect(env.CORS_ALLOWED_ORIGINS).toEqual(['http://localhost:5173', 'http://localhost:4173']);
    expect(env.PORT).toBe(3000);
  });

  it('falla sin DATABASE_URL', () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });

  it('las integraciones opcionales vacías cuentan como no configuradas', () => {
    const env = parseEnv({ ...valid, GOOGLE_CLIENT_ID: '', CLOUDINARY_URL: '' });
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(env.CLOUDINARY_URL).toBeUndefined();
  });

  it('una CLOUDINARY_URL con formato inválido cuenta como no configurada y avisa sin mostrar el valor', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const env = parseEnv({ ...valid, CLOUDINARY_URL: '"cloudinary://key:S3cr3tValue@demo"' });
    expect(env.CLOUDINARY_URL).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    const message = warn.mock.calls.flat().join(' ');
    expect(message).toMatch(/CLOUDINARY_URL/);
    expect(message).not.toContain('S3cr3tValue');
  });

  it('una CLOUDINARY_URL que pasa el formato pero no es una URL válida cuenta como no configurada', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const env = parseEnv({ ...valid, CLOUDINARY_URL: 'cloudinary://key:S3cr/etValue@demo' });
    expect(env.CLOUDINARY_URL).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls.flat().join(' ')).not.toContain('S3cr/etValue');
  });

  it('una CLOUDINARY_URL válida se conserva sin avisos', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const env = parseEnv({ ...valid, CLOUDINARY_URL: 'cloudinary://key:S3cr3tValue@demo' });
    expect(env.CLOUDINARY_URL).toBe('cloudinary://key:S3cr3tValue@demo');
    expect(warn).not.toHaveBeenCalled();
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
