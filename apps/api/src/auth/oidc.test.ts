import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  generatePkcePair,
  hasMfaAssurance,
  signOidcCookie,
  verifyJwtWithJwks,
  verifyOidcCookie,
  type JwksDocument,
} from './oidc-crypto';

function createRs256KeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const jwk = publicKey.export({ format: 'jwk' });
  const kid = 'test-key-1';
  const jwks: JwksDocument = {
    keys: [
      {
        ...jwk,
        kty: 'RSA',
        kid,
        alg: 'RS256',
        use: 'sig',
      },
    ],
  };
  return { privateKey, jwks, kid };
}

function signTestJwt(
  payload: Record<string, unknown>,
  privateKey: crypto.KeyObject,
  headerOverrides: Record<string, unknown> = {},
): string {
  const header = { alg: 'RS256', typ: 'JWT', kid: 'test-key-1', ...headerOverrides };
  const h = Buffer.from(JSON.stringify(header)).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.sign('sha256', Buffer.from(`${h}.${p}`), privateKey).toString('base64url');
  return `${h}.${p}.${sig}`;
}

test('PKCE pair uses S256 and produces matching SHA-256 challenge', () => {
  const pair = generatePkcePair();
  assert.equal(pair.method, 'S256');
  assert.ok(pair.codeVerifier.length >= 43);
  const recomputed = crypto.createHash('sha256').update(pair.codeVerifier).digest('base64url');
  assert.equal(pair.codeChallenge, recomputed);
});

test('OIDC transaction cookie rejects tampering and expiration', () => {
  const secret = 'test-hmac-secret-key-at-least-32-bytes';
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    state: 'state-123',
    nonce: 'nonce-456',
    codeVerifier: 'verifier-789',
    exp: nowSec + 300,
  };
  const cookie = signOidcCookie(payload, secret);
  assert.deepEqual(verifyOidcCookie(cookie, secret), payload);
  assert.equal(verifyOidcCookie(cookie, 'wrong-secret'), null);
  assert.equal(verifyOidcCookie(`${cookie}x`, secret), null);

  const expiredCookie = signOidcCookie({ ...payload, exp: nowSec - 10 }, secret);
  assert.equal(verifyOidcCookie(expiredCookie, secret), null);
});

test('verifyJwtWithJwks accepts valid RS256 ID token', () => {
  const { privateKey, jwks } = createRs256KeyPair();
  const now = Math.floor(Date.now() / 1000);
  const jwt = signTestJwt(
    {
      iss: 'https://auth.example.org',
      sub: 'zitadel-user-123',
      aud: 'client-abc',
      exp: now + 300,
      nonce: 'nonce-ok',
      amr: ['pwd', 'otp'],
    },
    privateKey,
  );

  const claims = verifyJwtWithJwks(jwt, jwks, {
    expectedIssuer: 'https://auth.example.org',
    expectedAudience: 'client-abc',
    expectedNonce: 'nonce-ok',
    nowSeconds: now,
  });

  assert.equal(claims.sub, 'zitadel-user-123');
  assert.equal(hasMfaAssurance(claims), true);
});

test('verifyJwtWithJwks rejects bad signature, alg=none, issuer, audience, nonce, and expiry', () => {
  const { privateKey, jwks } = createRs256KeyPair();
  const other = createRs256KeyPair();
  const now = Math.floor(Date.now() / 1000);
  const basePayload = {
    iss: 'https://auth.example.org',
    sub: 'zitadel-user-123',
    aud: 'client-abc',
    exp: now + 300,
    nonce: 'nonce-ok',
  };

  // Bad signature
  const badSigJwt = signTestJwt(basePayload, other.privateKey);
  assert.throws(() =>
    verifyJwtWithJwks(badSigJwt, jwks, {
      expectedIssuer: 'https://auth.example.org',
      expectedAudience: 'client-abc',
      expectedNonce: 'nonce-ok',
      nowSeconds: now,
    }),
  );

  // Disallowed alg: none
  const noneJwt = `${Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url')}.${Buffer.from(JSON.stringify(basePayload)).toString('base64url')}.`;
  assert.throws(() =>
    verifyJwtWithJwks(noneJwt, jwks, {
      expectedIssuer: 'https://auth.example.org',
      expectedAudience: 'client-abc',
      expectedNonce: 'nonce-ok',
      nowSeconds: now,
    }),
  );

  // Wrong issuer
  const wrongIss = signTestJwt({ ...basePayload, iss: 'https://evil.example.org' }, privateKey);
  assert.throws(() =>
    verifyJwtWithJwks(wrongIss, jwks, {
      expectedIssuer: 'https://auth.example.org',
      expectedAudience: 'client-abc',
      expectedNonce: 'nonce-ok',
      nowSeconds: now,
    }),
  );

  // Wrong audience
  const wrongAud = signTestJwt({ ...basePayload, aud: 'other-client' }, privateKey);
  assert.throws(() =>
    verifyJwtWithJwks(wrongAud, jwks, {
      expectedIssuer: 'https://auth.example.org',
      expectedAudience: 'client-abc',
      expectedNonce: 'nonce-ok',
      nowSeconds: now,
    }),
  );

  // Wrong nonce
  const wrongNonce = signTestJwt({ ...basePayload, nonce: 'tampered' }, privateKey);
  assert.throws(() =>
    verifyJwtWithJwks(wrongNonce, jwks, {
      expectedIssuer: 'https://auth.example.org',
      expectedAudience: 'client-abc',
      expectedNonce: 'nonce-ok',
      nowSeconds: now,
    }),
  );

  // Expired token
  const expired = signTestJwt({ ...basePayload, exp: now - 120 }, privateKey);
  assert.throws(() =>
    verifyJwtWithJwks(expired, jwks, {
      expectedIssuer: 'https://auth.example.org',
      expectedAudience: 'client-abc',
      expectedNonce: 'nonce-ok',
      nowSeconds: now,
    }),
  );
});

test('hasMfaAssurance fails closed on password-only or missing amr', () => {
  const base = {
    iss: 'https://auth.example.org',
    sub: 'u1',
    aud: 'c1',
    exp: Math.floor(Date.now() / 1000) + 60,
  };
  assert.equal(hasMfaAssurance(base), false);
  assert.equal(hasMfaAssurance({ ...base, amr: [] }), false);
  assert.equal(hasMfaAssurance({ ...base, amr: ['pwd'] }), false);
  assert.equal(hasMfaAssurance({ ...base, amr: ['pwd', 'otp'] }), true);
  assert.equal(hasMfaAssurance({ ...base, amr: ['pwd', 'mfa'] }), true);
  assert.equal(hasMfaAssurance({ ...base, amr: ['pwd', 'totp'] }), true);
});
