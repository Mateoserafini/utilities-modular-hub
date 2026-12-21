import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { createGoogleVerifier, type GoogleVerifier } from '../google-verifier';

const CLIENT_ID = 'mi-app.apps.googleusercontent.com';
let privateKey: CryptoKey;
let verify: GoogleVerifier;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256' };
  verify = createGoogleVerifier({ clientId: CLIENT_ID, jwks: createLocalJWKSet({ keys: [jwk] }) });
});

function token(
  claims: Record<string, unknown>,
  opts: { aud?: string; iss?: string; exp?: string; key?: CryptoKey } = {},
) {
  return new SignJWT({ email: 'ana@gmail.com', email_verified: true, name: 'Ana', ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setSubject('google-sub-123')
    .setIssuer(opts.iss ?? 'https://accounts.google.com')
    .setAudience(opts.aud ?? CLIENT_ID)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? '5m')
    .sign(opts.key ?? privateKey);
}

describe('createGoogleVerifier', () => {
  it('devuelve sub, email normalizado y nombre de un token válido', async () => {
    await expect(verify(await token({ email: 'Ana@Gmail.com' }))).resolves.toEqual({
      googleId: 'google-sub-123',
      email: 'ana@gmail.com',
      name: 'Ana',
    });
  });

  it('acepta el issuer sin https', async () => {
    await expect(verify(await token({}, { iss: 'accounts.google.com' }))).resolves.toBeTruthy();
  });

  it('rechaza otra audiencia', async () => {
    await expect(verify(await token({}, { aud: 'otra-app' }))).rejects.toMatchObject({
      code: 'ERR_JWT_CLAIM_VALIDATION_FAILED',
      claim: 'aud',
    });
  });

  it('rechaza otro issuer', async () => {
    await expect(verify(await token({}, { iss: 'https://evil.example' }))).rejects.toMatchObject({
      code: 'ERR_JWT_CLAIM_VALIDATION_FAILED',
      claim: 'iss',
    });
  });

  it('rechaza un token vencido', async () => {
    await expect(verify(await token({}, { exp: '-1m' }))).rejects.toMatchObject({
      code: 'ERR_JWT_EXPIRED',
    });
  });

  it('rechaza un email no verificado por Google', async () => {
    await expect(verify(await token({ email_verified: false }))).rejects.toBeInstanceOf(
      ZodError,
    );
  });

  it('sin nombre usa la parte local del email', async () => {
    await expect(verify(await token({ name: undefined }))).resolves.toEqual({
      googleId: 'google-sub-123',
      email: 'ana@gmail.com',
      name: 'ana',
    });
  });

  it('rechaza un token firmado con otra clave aunque use el mismo kid', async () => {
    const other = await generateKeyPair('RS256');
    await expect(verify(await token({}, { key: other.privateKey }))).rejects.toMatchObject({
      code: 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
    });
  });

  it('trunca nombres >120 chars y usa fallback del email si viene vacío o solo espacios (MED-03)', async () => {
    const longName = 'A'.repeat(180);
    await expect(verify(await token({ name: longName }))).resolves.toMatchObject({
      name: 'A'.repeat(120),
    });
    await expect(verify(await token({ name: '   ' }))).resolves.toMatchObject({
      name: 'ana',
    });
  });

  it('rechaza algoritmos distintos de RS256 (MED-03)', async () => {
    const hs = await new SignJWT({ email: 'ana@gmail.com', email_verified: true, name: 'Ana' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('google-sub-123')
      .setIssuer('https://accounts.google.com')
      .setAudience(CLIENT_ID)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode('secret-de-al-menos-32-caracteres-para-test'));
    await expect(verify(hs)).rejects.toMatchObject({
      code: 'ERR_JOSE_ALG_NOT_ALLOWED',
    });
  });
});
