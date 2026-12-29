import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectAllowedFileType,
  derivePurposeKey,
  encryptSecret,
  decryptSecret,
  generateTotpCode,
  generateTotpSecret,
  isSafeInternalPath,
  isValidSafeStorageKey,
  redactSensitiveMetadata,
  resolveMasterEncryptionKey,
  sanitizeCmsHtml,
  verifyTotpCode,
} from './security';

test('sanitizeCmsHtml strips script tags, event handlers, and javascript: links', () => {
  const dirty =
    '<h2>Ethics</h2><script>alert(1)</script><p onclick="evil()">Text <a href="javascript:alert(2)">Bad</a> <a href="https://example.org">Good</a></p>';
  const clean = sanitizeCmsHtml(dirty);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('https://example.org'), true);
  assert.equal(clean.includes('<h2>Ethics</h2>'), true);
});

test('detectAllowedFileType detects valid PDF, PNG, JPEG, WEBP and blocks executables', () => {
  assert.equal(detectAllowedFileType(Buffer.from('%PDF-1.7\n1 0 obj...'))?.mimeType, 'application/pdf');
  assert.equal(
    detectAllowedFileType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]))?.mimeType,
    'image/png',
  );
  assert.equal(
    detectAllowedFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]))?.mimeType,
    'image/jpeg',
  );
  assert.equal(
    detectAllowedFileType(Buffer.from('RIFF\x00\x00\x00\x00WEBP1234'))?.mimeType,
    'image/webp',
  );
  // ELF/MZ/HTML disguised as PDF
  assert.equal(detectAllowedFileType(Buffer.from('<script>alert(1)</script>')), null);
  assert.equal(detectAllowedFileType(Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00')), null);
});

test('isValidSafeStorageKey prevents path traversal', () => {
  assert.equal(isValidSafeStorageKey('public/550e8400-e29b-41d4-a716-446655440000.pdf'), true);
  assert.equal(isValidSafeStorageKey('../etc/passwd'), false);
  assert.equal(isValidSafeStorageKey('public/../../secret.pdf'), false);
  assert.equal(isValidSafeStorageKey('public/shell.sh'), false);
});

test('encryptSecret / decryptSecret round-trips with AES-256-GCM', () => {
  const key = 'test-encryption-key-material-for-unit-test';
  const encrypted = encryptSecret('JBSWY3DPEHPK3PXP', key);
  assert.notEqual(encrypted, 'JBSWY3DPEHPK3PXP');
  assert.equal(decryptSecret(encrypted, key), 'JBSWY3DPEHPK3PXP');
});

test('TOTP generate and verify works across current time step', () => {
  const secret = generateTotpSecret();
  const code = generateTotpCode(secret);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotpCode(secret, code), true);
  assert.equal(verifyTotpCode(secret, '000000' === code ? '111111' : '000000'), false);
});

test('resolveMasterEncryptionKey fails closed outside development/test and HKDF isolates subkeys', () => {
  assert.throws(() => resolveMasterEncryptionKey(undefined, 'production'));
  assert.throws(() => resolveMasterEncryptionKey('too-short', 'staging'));
  assert.throws(() => resolveMasterEncryptionKey('', 'preview'));

  const master = resolveMasterEncryptionKey(
    '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    'production',
  );
  const kTotp = derivePurposeKey(master, 'totp-aes');
  const kOtp = derivePurposeKey(master, 'otp-hmac');
  const kRec = derivePurposeKey(master, 'recovery-hmac');
  const kPrev = derivePurposeKey(master, 'preview-hmac');
  assert.equal(new Set([master, kTotp, kOtp, kRec, kPrev]).size, 5);

  // Backward-compatible legacy decrypt fallback
  const legacyCipher = encryptSecret('JBSWY3DPEHPK3PXP', master);
  assert.equal(decryptSecret(legacyCipher, kTotp, master), 'JBSWY3DPEHPK3PXP');
});

test('isSafeInternalPath blocks open redirects and protocol-relative or javascript: URIs', () => {
  assert.equal(isSafeInternalPath('/editorial?tab=pages'), true);
  assert.equal(isSafeInternalPath('/platform-admin/reviews/123'), true);
  assert.equal(isSafeInternalPath('//evil.example/login'), false);
  assert.equal(isSafeInternalPath('/\\evil.example'), false);
  assert.equal(isSafeInternalPath('javascript:alert(1)'), false);
  assert.equal(isSafeInternalPath('https://evil.example'), false);
  assert.equal(isSafeInternalPath('/valid\r\nHeader: injected'), false);
});

test('redactSensitiveMetadata masks secrets and tokens', () => {
  const out = redactSensitiveMetadata({
    email: 'admin@ijfma.org',
    password: 'super-secret-password',
    nested: { resetToken: 'abc123', title: 'Issue 1' },
  });
  assert.equal(out.email, 'admin@ijfma.org');
  assert.equal(out.password, '[REDACTED]');
  assert.equal((out.nested as Record<string, unknown>).resetToken, '[REDACTED]');
  assert.equal((out.nested as Record<string, unknown>).title, 'Issue 1');
});
