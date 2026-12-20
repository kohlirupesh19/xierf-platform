import crypto from 'node:crypto';

export interface JwkKey {
  kty: string;
  kid?: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
  crv?: string;
  x?: string;
  y?: string;
}

export interface JwksDocument {
  keys: JwkKey[];
}

export interface VerifiedIdTokenClaims {
  iss: string;
  sub: string;
  aud: string | string[];
  exp: number;
  nbf?: number;
  iat?: number;
  nonce?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  amr?: string[];
  acr?: string;
  'urn:zitadel:iam:user:resourceowner:id'?: string;
  [key: string]: unknown;
}

export interface OidcStateCookiePayload {
  state: string;
  nonce: string;
  codeVerifier: string;
  exp: number;
}

const ALLOWED_ALGS = new Set(['RS256', 'ES256']);
const SECOND_FACTOR_AMR_VALUES = new Set(['otp', 'mfa', 'totp', 'hwk', 'swk', 'sms', 'email']);

export function generatePkcePair(): {
  codeVerifier: string;
  codeChallenge: string;
  method: 'S256';
} {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge, method: 'S256' };
}

export function generateRandomParam(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function signOidcCookie(payload: OidcStateCookiePayload, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyOidcCookie(raw: string, secret: string): OidcStateCookiePayload | null {
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (!safeEqual(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as OidcStateCookiePayload;
    if (
      typeof parsed.state !== 'string' ||
      typeof parsed.nonce !== 'string' ||
      typeof parsed.codeVerifier !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function verifyJwtWithJwks(
  jwt: string,
  jwks: JwksDocument,
  options: {
    expectedIssuer: string;
    expectedAudience: string;
    expectedNonce?: string;
    clockSkewSeconds?: number;
    nowSeconds?: number;
  },
): VerifiedIdTokenClaims {
  const parts = jwt.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT: expected 3 segments');
  }
  const [headerB64, payloadB64, sigB64] = parts;

  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (!header.alg || !ALLOWED_ALGS.has(header.alg)) {
    throw new Error(`Unsupported or disallowed JWT algorithm: ${header.alg ?? 'none'}`);
  }

  const candidateKeys = jwks.keys.filter((k) => {
    if (k.use && k.use !== 'sig') return false;
    if (header.kid && k.kid && k.kid !== header.kid) return false;
    return true;
  });

  if (candidateKeys.length === 0) {
    throw new Error('No matching JWK found for token signature verification');
  }

  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = Buffer.from(sigB64, 'base64url');
  let signatureValid = false;

  for (const jwk of candidateKeys) {
    try {
      const publicKey = crypto.createPublicKey({ key: jwk as unknown as crypto.JsonWebKey, format: 'jwk' });
      const verified =
        header.alg === 'ES256'
          ? crypto.verify('sha256', signingInput, { key: publicKey, dsaEncoding: 'ieee-p1363' }, signature)
          : crypto.verify('sha256', signingInput, publicKey, signature);
      if (verified) {
        signatureValid = true;
        break;
      }
    } catch {
      // Try next matching key
    }
  }

  if (!signatureValid) {
    throw new Error('JWT signature verification failed');
  }

  const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as VerifiedIdTokenClaims;
  const now = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  const skew = options.clockSkewSeconds ?? 60;

  if (!claims.iss || claims.iss.replace(/\/$/, '') !== options.expectedIssuer.replace(/\/$/, '')) {
    throw new Error('JWT issuer mismatch');
  }

  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(options.expectedAudience)) {
    throw new Error('JWT audience mismatch');
  }

  if (typeof claims.exp !== 'number' || claims.exp + skew < now) {
    throw new Error('JWT has expired');
  }

  if (typeof claims.nbf === 'number' && claims.nbf - skew > now) {
    throw new Error('JWT is not yet valid');
  }

  if (!claims.sub || typeof claims.sub !== 'string') {
    throw new Error('JWT missing immutable subject (sub) claim');
  }

  if (options.expectedNonce !== undefined) {
    if (typeof claims.nonce !== 'string' || !safeEqual(claims.nonce, options.expectedNonce)) {
      throw new Error('JWT nonce mismatch');
    }
  }

  return claims;
}

/**
 * Verifies RFC 8176 `amr` (Authentication Methods References) evidence for MFA.
 * Fails closed: returns false when `amr` is missing, empty, or contains only password (`pwd`).
 */
export function hasMfaAssurance(claims: VerifiedIdTokenClaims): boolean {
  if (!Array.isArray(claims.amr) || claims.amr.length === 0) {
    return false;
  }
  const normalized = claims.amr.map((v) => String(v).toLowerCase());
  return normalized.some((v) => SECOND_FACTOR_AMR_VALUES.has(v));
}
