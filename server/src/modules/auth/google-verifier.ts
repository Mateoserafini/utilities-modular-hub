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
  name: z.string().optional(),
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
      algorithms: ['RS256'],
    });
    const claims = claimsSchema.parse(payload);
    const email = claims.email.toLowerCase();
    const fallbackName = email.split('@')[0]!.slice(0, 120);
    const trimmedName = claims.name?.trim().slice(0, 120);
    return {
      googleId: claims.sub,
      email,
      name: trimmedName && trimmedName.length > 0 ? trimmedName : fallbackName,
    };
  };
}
