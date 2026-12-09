import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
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
  opts: { aud?: string; iss?: string; exp?: string } = {},
) {
  return new SignJWT({ email: 'ana@gmail.com', email_verified: true, name: 'Ana', ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setSubject('google-sub-123')
    .setIssuer(opts.iss ?? 'https://accounts.google.com')
    .setAudience(opts.aud ?? CLIENT_ID)
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? '5m')
    .sign(privateKey);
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
    await expect(verify(await token({}, { aud: 'otra-app' }))).rejects.toThrow();
  });

  it('rechaza otro issuer', async () => {
    await expect(verify(await token({}, { iss: 'https://evil.example' }))).rejects.toThrow();
  });

  it('rechaza un token vencido', async () => {
    await expect(verify(await token({}, { exp: '-1m' }))).rejects.toThrow();
  });

  it('rechaza un email no verificado por Google', async () => {
    await expect(verify(await token({ email_verified: false }))).rejects.toThrow();
  });

  it('sin nombre usa la parte local del email', async () => {
    await expect(verify(await token({ name: undefined }))).resolves.toMatchObject({ name: 'ana' });
  });
});
