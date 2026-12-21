import { describe, expect, it } from 'vitest';
import {
  demoInputSchema,
  forgotPasswordInputSchema,
  googleAuthInputSchema,
  loginInputSchema,
  messageResponseSchema,
  registerInputSchema,
  resetPasswordInputSchema,
  verifyEmailInputSchema,
  verifyEmailResponseSchema,
} from '../index';

const base = { name: 'Ana', email: 'Ana@Mail.com ', password: 'secreta123' };

describe('registerInputSchema', () => {
  it('normaliza el email a minúsculas y sin espacios', () => {
    expect(registerInputSchema.parse(base).email).toBe('ana@mail.com');
  });

  it('rechaza contraseña de menos de 8 caracteres', () => {
    expect(registerInputSchema.safeParse({ ...base, password: 'corta' }).success).toBe(false);
  });

  it('la contraseña de 7 caracteres se rechaza y la de 8 se acepta', () => {
    expect(registerInputSchema.safeParse({ ...base, password: '1234567' }).success).toBe(false);
    expect(registerInputSchema.safeParse({ ...base, password: '12345678' }).success).toBe(true);
  });

  it('el nombre vacío y el de 121 caracteres se rechazan; el de 120 se acepta', () => {
    expect(registerInputSchema.safeParse({ ...base, name: '' }).success).toBe(false);
    expect(registerInputSchema.safeParse({ ...base, name: 'a'.repeat(121) }).success).toBe(false);
    expect(registerInputSchema.safeParse({ ...base, name: 'a'.repeat(120) }).success).toBe(true);
  });

  it('rechaza un email inválido', () => {
    expect(registerInputSchema.safeParse({ ...base, email: 'no-es-email' }).success).toBe(false);
  });

  it('rechaza una zona horaria inexistente', () => {
    expect(registerInputSchema.safeParse({ ...base, timezone: 'Mars/Olympus' }).success).toBe(
      false,
    );
  });

  it('acepta una zona horaria IANA válida', () => {
    expect(
      registerInputSchema.safeParse({ ...base, timezone: 'America/Argentina/Buenos_Aires' })
        .success,
    ).toBe(true);
  });

  it('descarta propiedades desconocidas', () => {
    expect(registerInputSchema.parse({ ...base, role: 'admin' })).not.toHaveProperty('role');
  });

  it('valida límite de 72 bytes UTF-8 en contraseña (ASCII, acentos y emojis)', () => {
    expect(registerInputSchema.safeParse({ ...base, password: 'a'.repeat(72) }).success).toBe(true);
    expect(registerInputSchema.safeParse({ ...base, password: 'a'.repeat(73) }).success).toBe(
      false,
    );
    // 'ñ' ocupa 2 bytes UTF-8: 36 = 72 bytes (ok), 37 = 74 bytes (rechazado).
    expect(registerInputSchema.safeParse({ ...base, password: 'ñ'.repeat(36) }).success).toBe(true);
    expect(registerInputSchema.safeParse({ ...base, password: 'ñ'.repeat(37) }).success).toBe(
      false,
    );
    // '😀' ocupa 4 bytes UTF-8: 18 = 72 bytes (ok), 19 = 76 bytes y 25 = 100 bytes (rechazados).
    expect(registerInputSchema.safeParse({ ...base, password: '😀'.repeat(18) }).success).toBe(
      true,
    );
    expect(registerInputSchema.safeParse({ ...base, password: '😀'.repeat(19) }).success).toBe(
      false,
    );
    expect(registerInputSchema.safeParse({ ...base, password: '😀'.repeat(25) }).success).toBe(
      false,
    );
  });
});

describe('loginInputSchema, demoInputSchema y googleAuthInputSchema', () => {
  it('loginInputSchema normaliza email y valida contraseña no vacía de hasta 72 bytes UTF-8', () => {
    expect(loginInputSchema.parse({ email: ' Ana@Mail.com ', password: 'x' })).toEqual({
      email: 'ana@mail.com',
      password: 'x',
    });
    expect(loginInputSchema.safeParse({ email: 'ana@mail.com', password: '' }).success).toBe(false);
    expect(
      loginInputSchema.safeParse({ email: 'ana@mail.com', password: 'a'.repeat(72) }).success,
    ).toBe(true);
    expect(
      loginInputSchema.safeParse({ email: 'ana@mail.com', password: 'a'.repeat(73) }).success,
    ).toBe(false);
    expect(
      loginInputSchema.safeParse({ email: 'ana@mail.com', password: '😀'.repeat(19) }).success,
    ).toBe(false);
  });

  it('demoInputSchema acepta vacío o timezone IANA válida, rechaza inválida y descarta extras', () => {
    expect(demoInputSchema.parse({})).toEqual({});
    expect(demoInputSchema.parse({ timezone: 'America/Argentina/Buenos_Aires', extra: 1 })).toEqual(
      { timezone: 'America/Argentina/Buenos_Aires' },
    );
    expect(demoInputSchema.safeParse({ timezone: 'Not/A_Zone' }).success).toBe(false);
  });

  it('googleAuthInputSchema exige idToken de 1 a 4096 caracteres y timezone opcional válida', () => {
    expect(googleAuthInputSchema.safeParse({ idToken: '' }).success).toBe(false);
    expect(googleAuthInputSchema.safeParse({ idToken: 't'.repeat(4096) }).success).toBe(true);
    expect(googleAuthInputSchema.safeParse({ idToken: 't'.repeat(4097) }).success).toBe(false);
    expect(
      googleAuthInputSchema.safeParse({ idToken: 'tok', timezone: 'Mars/Phobos' }).success,
    ).toBe(false);
    expect(googleAuthInputSchema.parse({ idToken: 'tok', timezone: 'UTC' })).toEqual({
      idToken: 'tok',
      timezone: 'UTC',
    });
  });
});

describe('verificación de email', () => {
  it('verifyEmailInputSchema exige un token no vacío de hasta 128 caracteres', () => {
    expect(verifyEmailInputSchema.safeParse({ token: 'abc' }).success).toBe(true);
    expect(verifyEmailInputSchema.safeParse({ token: '' }).success).toBe(false);
    expect(verifyEmailInputSchema.safeParse({}).success).toBe(false);
    expect(verifyEmailInputSchema.safeParse({ token: 'a'.repeat(128) }).success).toBe(true);
    expect(verifyEmailInputSchema.safeParse({ token: 'a'.repeat(129) }).success).toBe(false);
  });

  it('verifyEmailResponseSchema acepta solo emailVerified true', () => {
    expect(verifyEmailResponseSchema.parse({ data: { emailVerified: true } })).toEqual({
      data: { emailVerified: true },
    });
    expect(verifyEmailResponseSchema.safeParse({ data: { emailVerified: false } }).success).toBe(
      false,
    );
  });
});

describe('recuperación de contraseña', () => {
  it('forgotPasswordInputSchema normaliza el email y rechaza uno inválido', () => {
    expect(forgotPasswordInputSchema.parse({ email: ' Ana@Mail.com ' })).toEqual({
      email: 'ana@mail.com',
    });
    expect(forgotPasswordInputSchema.safeParse({ email: 'no-es-email' }).success).toBe(false);
    expect(forgotPasswordInputSchema.safeParse({}).success).toBe(false);
  });

  it('resetPasswordInputSchema exige token (1 a 128) y la contraseña del registro (8 a 72)', () => {
    const ok = { token: 'abc', password: '12345678' };
    expect(resetPasswordInputSchema.safeParse(ok).success).toBe(true);
    expect(resetPasswordInputSchema.safeParse({ ...ok, token: '' }).success).toBe(false);
    expect(resetPasswordInputSchema.safeParse({ ...ok, token: 'a'.repeat(129) }).success).toBe(
      false,
    );
    expect(resetPasswordInputSchema.safeParse({ ...ok, password: '1234567' }).success).toBe(false);
    expect(resetPasswordInputSchema.safeParse({ ...ok, password: 'a'.repeat(73) }).success).toBe(
      false,
    );
    expect(resetPasswordInputSchema.safeParse({ ...ok, password: 'a'.repeat(72) }).success).toBe(
      true,
    );
  });

  it('messageResponseSchema acepta { data: { message } }', () => {
    expect(messageResponseSchema.parse({ data: { message: 'ok' } })).toEqual({
      data: { message: 'ok' },
    });
    expect(messageResponseSchema.safeParse({ data: {} }).success).toBe(false);
  });
});
