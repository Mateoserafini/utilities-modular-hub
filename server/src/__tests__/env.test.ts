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

  it('en Vercel, sin NODE_ENV falla nombrando NODE_ENV', () => {
    expect(() => parseEnv({ ...valid, NODE_ENV: undefined, VERCEL: '1' })).toThrow(/NODE_ENV/);
    expect(() => parseEnv({ ...valid, NODE_ENV: '', VERCEL: '1' })).toThrow(/NODE_ENV/);
  });

  it('en Vercel, con NODE_ENV definido arranca', () => {
    expect(parseEnv({ ...valid, NODE_ENV: 'production', VERCEL: '1' }).NODE_ENV).toBe('production');
  });

  it('en local, sin NODE_ENV (o vacío) queda en development', () => {
    expect(parseEnv({ ...valid, NODE_ENV: undefined }).NODE_ENV).toBe('development');
    expect(parseEnv({ ...valid, NODE_ENV: '' }).NODE_ENV).toBe('development');
  });

  it('la entrada de Vercel falla al cargar si falta NODE_ENV', async () => {
    vi.resetModules();
    vi.stubEnv('VERCEL', '1');
    vi.stubEnv('NODE_ENV', undefined);
    try {
      await expect(import('../vercel')).rejects.toThrow(/NODE_ENV/);
    } finally {
      vi.unstubAllEnvs();
    }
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

  it('el mail: sin RESEND_API_KEY queda sin configurar, con remitente y APP_URL por defecto', () => {
    const env = parseEnv({ ...valid, RESEND_API_KEY: '', MAIL_FROM: '', APP_URL: '' });
    expect(env.RESEND_API_KEY).toBeUndefined();
    expect(env.MAIL_FROM).toBe('Modular Hub <no-reply@matuserafini.com>');
    expect(env.APP_URL).toBe('http://localhost:5173');
  });

  it('el mail: respeta RESEND_API_KEY, MAIL_FROM y APP_URL (sin barra final)', () => {
    const env = parseEnv({
      ...valid,
      RESEND_API_KEY: 're_123',
      MAIL_FROM: 'Otro <otro@example.com>',
      APP_URL: 'https://modular-hub.matuserafini.com/',
    });
    expect(env.RESEND_API_KEY).toBe('re_123');
    expect(env.MAIL_FROM).toBe('Otro <otro@example.com>');
    expect(env.APP_URL).toBe('https://modular-hub.matuserafini.com');
  });

  it('falla si APP_URL no es URL', () => {
    expect(() => parseEnv({ ...valid, APP_URL: 'nope' })).toThrow(/APP_URL/);
  });

  it('E2E_HOOKS es opcional', () => {
    expect(parseEnv(valid).E2E_HOOKS).toBeUndefined();
    expect(parseEnv({ ...valid, E2E_HOOKS: '1' }).E2E_HOOKS).toBe('1');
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
