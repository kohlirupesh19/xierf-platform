import assert from 'node:assert/strict';
import test from 'node:test';
import {
  describeUserAgent,
  generateNumericOtp,
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpSecret,
  hashOtp,
  hashRecoveryCode,
  redactSensitiveMetadata,
  verifyOtpHash,
  verifyTotpCodeWithStep,
} from '../common/security';
import {
  assertJournalAccess,
  assertJournalSetupAccess,
  evaluateMfaRequired,
  hasJournalRole,
  isDevAuthDisabled,
} from './guards';
import { getClientIp, type RequestAdminContext } from '../common/decorators';
import {
  renderAccountRecoveryEmail,
  renderEmailVerificationEmail,
  renderLoginOtpEmail,
  renderMfaConfiguredEmail,
  renderNewDeviceLoginEmail,
  renderPasswordChangedEmail,
  renderPasswordResetOtpEmail,
  renderSecurityNotificationEmail,
  renderSuspiciousLoginEmail,
} from '../mailer/email-templates';

const TEST_BRANDING = {
  applicationName: 'XIERF Test Dashboard',
  primaryColor: '#0F223D',
  accentColor: '#C9A227',
  supportEmail: 'security@xierf.org',
  dashboardUrl: 'https://admin.xierf.org',
};

test('generateNumericOtp produces exact 6-digit numeric strings with entropy', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const otp = generateNumericOtp(6);
    assert.match(otp, /^\d{6}$/);
    seen.add(otp);
  }
  assert.ok(seen.size >= 35, 'Expected high uniqueness across 40 generated OTPs');
});

test('hashOtp / verifyOtpHash enforces salt and pepper isolation', () => {
  const otp = '482910';
  const hash = hashOtp(otp, 'challenge-a', 'pepper-secret-1');
  assert.notEqual(hash, otp);
  assert.equal(verifyOtpHash(otp, 'challenge-a', hash, 'pepper-secret-1'), true);
  assert.equal(verifyOtpHash('482911', 'challenge-a', hash, 'pepper-secret-1'), false);
  assert.equal(verifyOtpHash(otp, 'challenge-b', hash, 'pepper-secret-1'), false);
  assert.equal(verifyOtpHash(otp, 'challenge-a', hash, 'wrong-pepper'), false);
});

test('generateRecoveryCodes produces formatted unique single-use codes and hashes consistently', () => {
  const codes = generateRecoveryCodes(10);
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  for (const c of codes) {
    assert.match(c, /^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  }
  const h1 = hashRecoveryCode(codes[0], 'pepper');
  const h2 = hashRecoveryCode(codes[0].toLowerCase().replace('-', ' '), 'pepper');
  assert.equal(h1, h2);
  assert.notEqual(h1, hashRecoveryCode(codes[1], 'pepper'));
});

test('verifyTotpCodeWithStep rejects replayed code in the same 30-second step', () => {
  const secret = generateTotpSecret();
  const now = Date.now();
  const code = generateTotpCode(secret, now);
  const firstStep = verifyTotpCodeWithStep(secret, code, 1, null, now);
  assert.ok(firstStep !== null);
  // Replay with same lastUsedStep must fail
  const replay = verifyTotpCodeWithStep(secret, code, 1, firstStep, now);
  assert.equal(replay, null);
  // Next time step succeeds
  const nextNow = now + 31_000;
  const nextCode = generateTotpCode(secret, nextNow);
  const nextStep = verifyTotpCodeWithStep(secret, nextCode, 1, firstStep, nextNow);
  assert.ok(nextStep !== null && nextStep > firstStep);
});

test('evaluateMfaRequired enforces policy modes accurately across roles', () => {
  // Super Admin ALWAYS requires MFA even when policy mode is OPTIONAL
  assert.equal(evaluateMfaRequired(['SUPER_ADMIN'], 'OPTIONAL', []), true);
  assert.equal(evaluateMfaRequired(['EDITOR'], 'OPTIONAL', []), false);
  assert.equal(evaluateMfaRequired(['EDITOR'], 'ALL_USERS', []), true);
  assert.equal(evaluateMfaRequired(['EDITOR'], 'ADMINS_ONLY', []), false);
  assert.equal(evaluateMfaRequired(['JOURNAL_ADMIN'], 'ADMINS_ONLY', []), true);
  assert.equal(evaluateMfaRequired(['JOURNAL_ADMIN'], 'SUPER_ADMINS_ONLY', []), false);
  assert.equal(evaluateMfaRequired(['SUPER_ADMIN'], 'SUPER_ADMINS_ONLY', []), true);
  assert.equal(evaluateMfaRequired(['EDITOR'], 'SELECTED_ROLES', ['MANAGING_EDITOR']), false);
  assert.equal(evaluateMfaRequired(['MANAGING_EDITOR'], 'SELECTED_ROLES', ['MANAGING_EDITOR']), true);
});

test('describeUserAgent formats browser and OS safely', () => {
  assert.equal(
    describeUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'),
    'Chrome on macOS',
  );
  assert.equal(describeUserAgent(null), 'Unknown device');
});

test('redactSensitiveMetadata masks OTP, recovery, challenge, and secret fields', () => {
  const out = redactSensitiveMetadata({
    email: 'a@b.org',
    otpCode: '123456',
    recoveryCode: 'ABCDE-FGHIJ',
    challengeToken: 'tok',
    nested: { secretKey: 'xyz', ok: true },
  });
  assert.equal(out.email, 'a@b.org');
  assert.equal(out.otpCode, '[REDACTED]');
  assert.equal(out.recoveryCode, '[REDACTED]');
  assert.equal(out.challengeToken, '[REDACTED]');
  assert.equal((out.nested as Record<string, unknown>).secretKey, '[REDACTED]');
  assert.equal((out.nested as Record<string, unknown>).ok, true);
});

test('all 9 security email templates render escaped HTML and plaintext', () => {
  const templates = [
    renderLoginOtpEmail(TEST_BRANDING, { userName: '<script>x</script>', otpCode: '654321', expiryMinutes: 5 }),
    renderEmailVerificationEmail(TEST_BRANDING, { userName: 'Alice', otpCode: '112233', expiryMinutes: 10 }),
    renderPasswordResetOtpEmail(TEST_BRANDING, { userName: 'Alice', otpCode: '998877', expiryMinutes: 10 }),
    renderMfaConfiguredEmail(TEST_BRANDING, { userName: 'Alice', methodLabel: 'TOTP', action: 'enabled' }),
    renderNewDeviceLoginEmail(TEST_BRANDING, { userName: 'Alice', deviceLabel: 'Chrome on macOS', authMethod: 'password_email_otp', timeIso: '2026-12-24T00:00:00Z' }),
    renderPasswordChangedEmail(TEST_BRANDING, { userName: 'Alice', timeIso: '2026-12-24T00:00:00Z' }),
    renderAccountRecoveryEmail(TEST_BRANDING, { userName: 'Alice', detail: 'Password reset completed', timeIso: '2026-12-24T00:00:00Z' }),
    renderSuspiciousLoginEmail(TEST_BRANDING, { userName: 'Alice', reason: 'Locked after 5 attempts', timeIso: '2026-12-24T00:00:00Z' }),
    renderSecurityNotificationEmail(TEST_BRANDING, { userName: 'Alice', title: 'Notice', message: 'Security update', timeIso: '2026-12-24T00:00:00Z' }),
  ];

  for (const t of templates) {
    assert.ok(t.subject.length > 5);
    assert.ok(t.text.length > 10);
    assert.ok(t.html.includes('XIERF Test Dashboard'));
    assert.equal(t.html.includes('<script>'), false, 'HTML must escape user input');
  }
});

test('isDevAuthDisabled fails closed in production, staging, preview, and test environments', () => {
  const mkCfg = (env: string, flag: string) =>
    ({
      get: (k: string) => (k === 'NODE_ENV' ? env : k === 'DEV_DISABLE_AUTH' ? flag : undefined),
    }) as any;

  assert.equal(isDevAuthDisabled(mkCfg('production', 'true')), false);
  assert.equal(isDevAuthDisabled(mkCfg('staging', 'true')), false);
  assert.equal(isDevAuthDisabled(mkCfg('preview', 'true')), false);
  assert.equal(isDevAuthDisabled(mkCfg('test', 'true')), false);
  assert.equal(isDevAuthDisabled(mkCfg('development', 'false')), false);
  assert.equal(isDevAuthDisabled(mkCfg('development', 'true')), true);
});

test('getClientIp ignores spoofed leftmost X-Forwarded-For and relies on Express req.ip', () => {
  const fakeReq = {
    headers: { 'x-forwarded-for': '1.2.3.4, 198.51.100.7' },
    ip: '198.51.100.7',
    socket: { remoteAddress: '10.0.0.2' },
  } as any;
  assert.equal(getClientIp(fakeReq), '198.51.100.7');
});

test('per-journal role and task scoping blocks cross-journal escalation (CHIEF_EDITOR on A, REVIEWER on B)', () => {
  const actor: RequestAdminContext = {
    id: 'u-1',
    email: 'chiefA@xierf.org',
    fullName: 'Chief A',
    isActive: true,
    emailVerified: true,
    accountStatus: 'ACTIVE',
    preferredMfaMethod: 'EMAIL_OTP',
    mustChangePassword: false,
    requireMfaReenroll: false,
    twoFactorEnabled: false,
    mfaRequired: true,
    roles: ['CHIEF_EDITOR', 'REVIEWER'],
    permissions: ['volumes.manage', 'issues.manage', 'articles.manage'],
    assignedJournalIds: ['journal-a', 'journal-b'],
    journalRoles: {
      'journal-a': ['CHIEF_EDITOR'],
      'journal-b': ['REVIEWER'],
    },
    taskScopes: {
      'journal-a': ['CONTENT_PAGE'],
    },
    sessionId: 's-1',
    csrfToken: 'csrf-1234567890abcdef',
    lastLoginAt: null,
  };

  assert.equal(hasJournalRole(actor, 'journal-a', ['CHIEF_EDITOR']), true);
  assert.equal(hasJournalRole(actor, 'journal-b', ['CHIEF_EDITOR']), false);
  assert.doesNotThrow(() => assertJournalSetupAccess(actor, 'journal-a'));
  assert.throws(() => assertJournalSetupAccess(actor, 'journal-b'));
  assert.throws(() =>
    assertJournalAccess(actor, 'journal-b', {
      allowedRoles: ['CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR'],
      allowedTaskTypes: ['ARTICLE_CHECK'],
    }),
  );
});
