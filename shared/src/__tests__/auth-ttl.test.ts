import { describe, expect, it } from 'vitest';
import { RESET_TOKEN_TTL_MINUTES, resetTokenTtlText } from '../index';

describe('vencimiento del link de recuperación', () => {
  it('son 30 minutos y el texto se deriva de ese valor', () => {
    expect(RESET_TOKEN_TTL_MINUTES).toBe(30);
    expect(resetTokenTtlText()).toBe(`${RESET_TOKEN_TTL_MINUTES} minutos`);
  });
});
