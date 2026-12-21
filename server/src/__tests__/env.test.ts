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
  it('parsea, separa los orígenes por coma y quita barras finales (MED-06)', () => {
    const env = parseEnv({
      ...valid,
      CORS_ALLOWED_ORIGINS: 'http://localhost:5173/, https://modular-hub.matuserafini.com///',
    });
    expect(env.CORS_ALLOWED_ORIGINS).toEqual([
      'http://localhost:5173',
      'https://modular-hub.matuserafini.com',
    ]);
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

  it('E2E_HOOKS es opcional en local pero se rechaza cuando VERCEL está definida (MED-06)', () => {
    expect(parseEnv(valid).E2E_HOOKS).toBeUndefined();
    expect(parseEnv({ ...valid, E2E_HOOKS: '1' }).E2E_HOOKS).toBe('1');
    expect(() =>
      parseEnv({ ...valid, NODE_ENV: 'development', VERCEL: '1', E2E_HOOKS: '1' }),
    ).toThrow(/E2E_HOOKS/);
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

describe('parseEnv: notificaciones', () => {
  const publicKey = Buffer.alloc(65, 4).toString('base64url');
  const privateKey = Buffer.alloc(32, 7).toString('base64url');
  const vapid = { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey };

  it('sin variables, todo queda sin configurar y el subject usa el remitente por defecto', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const env = parseEnv({ ...valid, VAPID_PUBLIC_KEY: '', QSTASH_CURRENT_SIGNING_KEY: '' });
    expect(env.VAPID_PUBLIC_KEY).toBeUndefined();
    expect(env.VAPID_PRIVATE_KEY).toBeUndefined();
    expect(env.QSTASH_CURRENT_SIGNING_KEY).toBeUndefined();
    expect(env.QSTASH_NEXT_SIGNING_KEY).toBeUndefined();
    expect(env.VAPID_SUBJECT).toBe('mailto:no-reply@matuserafini.com');
    expect(warn).not.toHaveBeenCalled();
  });

  it('con claves VAPID válidas las conserva, sin avisos', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const env = parseEnv({ ...valid, ...vapid });
    expect(env.VAPID_PUBLIC_KEY).toBe(publicKey);
    expect(env.VAPID_PRIVATE_KEY).toBe(privateKey);
    expect(warn).not.toHaveBeenCalled();
  });

  it('el subject por defecto sale de la dirección de MAIL_FROM', () => {
    expect(parseEnv({ ...valid, MAIL_FROM: 'Otro <otro@example.com>' }).VAPID_SUBJECT).toBe(
      'mailto:otro@example.com',
    );
    expect(parseEnv({ ...valid, MAIL_FROM: 'solo@example.com' }).VAPID_SUBJECT).toBe(
      'mailto:solo@example.com',
    );
  });

  it('respeta un VAPID_SUBJECT mailto: o https:; uno inválido se ignora con aviso', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parseEnv({ ...valid, VAPID_SUBJECT: 'mailto:yo@example.com' }).VAPID_SUBJECT).toBe(
      'mailto:yo@example.com',
    );
    expect(parseEnv({ ...valid, VAPID_SUBJECT: 'https://example.com' }).VAPID_SUBJECT).toBe(
      'https://example.com',
    );
    expect(warn).not.toHaveBeenCalled();
    expect(parseEnv({ ...valid, VAPID_SUBJECT: 'yo@example.com' }).VAPID_SUBJECT).toBe(
      'mailto:no-reply@matuserafini.com',
    );
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls.flat().join(' ')).toMatch(/VAPID_SUBJECT/);
  });

  it('claves VAPID inválidas o incompletas se ignoran con aviso sin mostrar el valor', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const bad of [
      { VAPID_PUBLIC_KEY: publicKey },
      { VAPID_PRIVATE_KEY: privateKey },
      { VAPID_PUBLIC_KEY: 'S3cretoCorto', VAPID_PRIVATE_KEY: privateKey },
      { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: 'S3cretoCorto' },
    ]) {
      warn.mockClear();
      const env = parseEnv({ ...valid, ...bad });
      expect(env.VAPID_PUBLIC_KEY).toBeUndefined();
      expect(env.VAPID_PRIVATE_KEY).toBeUndefined();
      expect(warn).toHaveBeenCalledTimes(1);
      const message = warn.mock.calls.flat().join(' ');
      expect(message).toMatch(/VAPID/);
      expect(message).not.toContain('S3cretoCorto');
      expect(message).not.toContain(privateKey);
    }
  });

  it('las dos claves de firma de QStash se conservan; con una sola se ignoran con aviso', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const both = parseEnv({
      ...valid,
      QSTASH_CURRENT_SIGNING_KEY: 'sig_current',
      QSTASH_NEXT_SIGNING_KEY: 'sig_next',
    });
    expect(both.QSTASH_CURRENT_SIGNING_KEY).toBe('sig_current');
    expect(both.QSTASH_NEXT_SIGNING_KEY).toBe('sig_next');
    expect(warn).not.toHaveBeenCalled();

    const one = parseEnv({ ...valid, QSTASH_CURRENT_SIGNING_KEY: 'sig_current' });
    expect(one.QSTASH_CURRENT_SIGNING_KEY).toBeUndefined();
    expect(one.QSTASH_NEXT_SIGNING_KEY).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    const message = warn.mock.calls.flat().join(' ');
    expect(message).toMatch(/QSTASH/);
    expect(message).not.toContain('sig_current');
  });
});
