import crypto from 'node:crypto';
import sanitizeHtml from 'sanitize-html';

export function sha256Hex(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const EPHEMERAL_DEV_MASTER_KEY = crypto.randomBytes(32).toString('hex');

export type CryptoPurpose = 'totp-aes' | 'otp-hmac' | 'recovery-hmac' | 'preview-hmac';

/**
 * Resolves the master encryption key and fails closed outside local development/test.
 */
export function resolveMasterEncryptionKey(
  configuredKey: string | undefined,
  nodeEnv: string | undefined,
): string {
  const trimmed = configuredKey?.trim() || '';
  if (trimmed.length >= 32) {
    return trimmed;
  }
  const env = (nodeEnv || process.env.NODE_ENV || 'development').toLowerCase();
  if (env !== 'development' && env !== 'test') {
    throw new Error(
      `FATAL: ENCRYPTION_KEY (minimum 32 characters) must be configured when NODE_ENV="${env}".`,
    );
  }
  if (env === 'test') {
    return 'test-only-deterministic-master-key-ijfma-32bytes';
  }
  return EPHEMERAL_DEV_MASTER_KEY;
}

/**
 * Derives a cryptographically isolated 256-bit subkey per primitive via HKDF-SHA256.
 */
export function derivePurposeKey(masterKey: string, purpose: CryptoPurpose): string {
  const derived = crypto.hkdfSync(
    'sha256',
    Buffer.from(masterKey, 'utf8'),
    Buffer.alloc(0),
    Buffer.from(`ijfma:${purpose}`, 'utf8'),
    32,
  );
  return Buffer.from(derived).toString('hex');
}

export function isSafeInternalPath(raw: string | null | undefined): boolean {
  return (
    typeof raw === 'string' &&
    raw.length > 0 &&
    raw.length <= 300 &&
    raw.startsWith('/') &&
    !raw.startsWith('//') &&
    !raw.startsWith('/\\') &&
    !/[\r\n\x00-\x1f]/.test(raw)
  );
}

function deriveKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptSecret(plaintext: string, keyMaterial: string): string {
  const key = deriveKey(keyMaterial);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(
  payload: string,
  keyMaterial: string,
  fallbackLegacyKeyMaterial?: string,
): string {
  const [ivB64, tagB64, dataB64] = payload.split('.');
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error('Malformed encrypted secret');
  }
  const tryDecrypt = (secretKey: string): string => {
    const key = deriveKey(secretKey);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  };
  try {
    return tryDecrypt(keyMaterial);
  } catch (err) {
    if (fallbackLegacyKeyMaterial && fallbackLegacyKeyMaterial !== keyMaterial) {
      return tryDecrypt(fallbackLegacyKeyMaterial);
    }
    throw err;
  }
}

// RFC 4648 Base32 encode/decode for TOTP secrets (RFC 6238)
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTotpSecret(bytes = 20): string {
  const buf = crypto.randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error('Invalid base32 character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpCode(base32Secret: string, timestampMs = Date.now(), stepSeconds = 30): string {
  const key = base32Decode(base32Secret);
  const counter = Math.floor(timestampMs / 1000 / stepSeconds);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    (((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff)) %
    1_000_000;
  return String(code).padStart(6, '0');
}

export function verifyTotpCode(base32Secret: string, candidate: string, windowSteps = 1): boolean {
  return verifyTotpCodeWithStep(base32Secret, candidate, windowSteps) !== null;
}

/**
 * Returns the matched 30-second TOTP time step (BigInt) so callers can reject
 * replayed codes within the same time window, or null when invalid.
 */
export function verifyTotpCodeWithStep(
  base32Secret: string,
  candidate: string,
  windowSteps = 1,
  lastUsedStep?: bigint | null,
  timestampMs = Date.now(),
): bigint | null {
  const normalized = candidate.trim();
  if (!/^\d{6}$/.test(normalized)) return null;
  const currentStep = Math.floor(timestampMs / 1000 / 30);
  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const step = BigInt(currentStep + delta);
    if (lastUsedStep !== null && lastUsedStep !== undefined && step <= lastUsedStep) {
      continue;
    }
    const expected = generateTotpCode(base32Secret, (currentStep + delta) * 30_000);
    if (timingSafeEqualString(expected, normalized)) return step;
  }
  return null;
}

/**
 * Generates a cryptographically secure numeric OTP using crypto.randomInt
 * (rejection-sampled internally; zero modulo bias).
 */
export function generateNumericOtp(length = 6): string {
  const safeLen = Math.min(8, Math.max(6, Math.floor(length)));
  let code = '';
  for (let i = 0; i < safeLen; i++) {
    code += String(crypto.randomInt(0, 10));
  }
  return code;
}

export function hashOtp(code: string, salt: string, pepper = ''): string {
  return crypto
    .createHmac('sha256', `${pepper}:${salt}`)
    .update(code.trim())
    .digest('hex');
}

export function verifyOtpHash(code: string, salt: string, expectedHash: string, pepper = ''): boolean {
  const computed = hashOtp(code, salt, pepper);
  return timingSafeEqualString(computed, expectedHash);
}

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRecoveryCodes(count = 10): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    let raw = '';
    for (let j = 0; j < 10; j++) {
      raw += RECOVERY_ALPHABET[crypto.randomInt(0, RECOVERY_ALPHABET.length)];
    }
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return codes;
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashRecoveryCode(code: string, pepper = ''): string {
  return crypto
    .createHmac('sha256', pepper || 'xierf-recovery-code')
    .update(normalizeRecoveryCode(code))
    .digest('hex');
}

export function describeUserAgent(ua: string | null | undefined): string {
  if (!ua) return 'Unknown device';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Chrome\//.test(ua) && !/Edg\//.test(ua)
      ? 'Chrome'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Safari\//.test(ua) && !/Chrome\//.test(ua)
          ? 'Safari'
          : 'Browser';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Macintosh|Mac OS X/.test(ua)
      ? 'macOS'
      : /Android/.test(ua)
        ? 'Android'
        : /iPhone|iPad|iOS/.test(ua)
          ? 'iOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Unknown OS';
  return `${browser} on ${os}`;
}

export function buildOtpAuthUri(email: string, secret: string, issuer = 'XIERF Dashboard'): string {
  const label = encodeURIComponent(`${issuer}:${email}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`;
}

export function sanitizeCmsHtml(dirty: string): string {
  return sanitizeHtml(dirty, {
    allowedTags: [
      'h1', 'h2', 'h3', 'h4', 'p', 'br', 'hr',
      'ul', 'ol', 'li', 'blockquote',
      'strong', 'b', 'em', 'i', 'u', 'sub', 'sup', 'code', 'pre',
      'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
    ],
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      th: ['colspan', 'rowspan'],
      td: ['colspan', 'rowspan'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer' }),
    },
    disallowedTagsMode: 'discard',
  });
}

export interface DetectedFileType {
  mimeType: string;
  extension: string;
  kind: 'pdf' | 'image';
}

/**
 * Inspects magic bytes so attackers cannot disguise executables as PDFs or images.
 */
export function detectAllowedFileType(buffer: Buffer): DetectedFileType | null {
  if (buffer.length < 12) return null;

  // PDF: %PDF-
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { mimeType: 'application/pdf', extension: 'pdf', kind: 'pdf' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: 'png', kind: 'image' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: 'jpg', kind: 'image' };
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: 'webp', kind: 'image' };
  }

  return null;
}

export function isValidSafeStorageKey(storageKey: string): boolean {
  // Strictly allow folder/uuid.ext style keys; block traversal, null bytes, backslashes
  return /^[a-z0-9_-]+\/[a-zA-Z0-9._-]+\.(pdf|png|jpg|webp)$/.test(storageKey) && !storageKey.includes('..');
}

export function redactSensitiveMetadata(meta: Record<string, unknown>): Record<string, unknown> {
  const blocked = /(password|token|secret|cookie|authorization|totp|otp|recovery|hash|challenge)/i;
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (blocked.test(key)) {
      result[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      result[key] = redactSensitiveMetadata(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }
  return result;
}
