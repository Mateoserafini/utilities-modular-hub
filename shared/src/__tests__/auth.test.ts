import { describe, expect, it } from 'vitest';
import { registerInputSchema } from '../index';

const base = { name: 'Ana', email: 'Ana@Mail.com ', password: 'secreta123' };

describe('registerInputSchema', () => {
  it('normaliza el email a minúsculas y sin espacios', () => {
    expect(registerInputSchema.parse(base).email).toBe('ana@mail.com');
  });

  it('rechaza contraseña de menos de 8 caracteres', () => {
    expect(registerInputSchema.safeParse({ ...base, password: 'corta' }).success).toBe(false);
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
