import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';

export interface GoogleIdentity {
  googleId: string;
  email: string;
  name: string;
}

export type GoogleVerifier = (idToken: string) => Promise<GoogleIdentity>;

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const GOOGLE_JWKS_URL = new URL('https://www.googleapis.com/oauth2/v3/certs');

const claimsSchema = z.object({
  sub: z.string().min(1),
  email: z.email(),
  email_verified: z.literal(true),
  name: z.string().trim().min(1).max(120).optional(),
});

/** Verifica firma, issuer, audiencia y vencimiento del idToken contra las claves públicas de Google. */
export function createGoogleVerifier(options: {
  clientId: string;
  jwks?: JWTVerifyGetKey;
}): GoogleVerifier {
  const jwks = options.jwks ?? createRemoteJWKSet(GOOGLE_JWKS_URL);
  return async (idToken) => {
    const { payload } = await jwtVerify(idToken, jwks, {
      issuer: GOOGLE_ISSUERS,
      audience: options.clientId,
    });
    const claims = claimsSchema.parse(payload);
    const email = claims.email.toLowerCase();
    return {
      googleId: claims.sub,
      email,
      name: claims.name ?? email.split('@')[0]!,
    };
  };
}
