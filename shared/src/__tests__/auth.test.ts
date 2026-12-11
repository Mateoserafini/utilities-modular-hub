import { describe, expect, it } from 'vitest';
import {
  forgotPasswordInputSchema,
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
