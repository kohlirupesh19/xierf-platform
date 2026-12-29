import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DOI_REGEX,
  loginSchema,
  createArticleSchema,
  createIssueSchema,
  createVolumeSchema,
  updateJournalSettingsSchema,
  updatePublisherSchema,
  createJournalSchema,
  createInvitationSchema,
  selfRegisterSchema,
  safeInternalPathSchema,
  passwordSchema,
  optionalSafeUrlSchema,
} from './index';

test('DOI_REGEX validates standard DOI strings and rejects junk', () => {
  assert.equal(DOI_REGEX.test('10.12345/ijfma.2026.001'), true);
  assert.equal(DOI_REGEX.test('10.1000/182'), true);
  assert.equal(DOI_REGEX.test('https://doi.org/10.1000/182'), false);
  assert.equal(DOI_REGEX.test('not-a-doi'), false);
});

test('optionalSafeUrlSchema allows https/http and rejects javascript:', () => {
  assert.equal(optionalSafeUrlSchema.parse('https://docs.google.com/forms/d/e/123/viewform'), 'https://docs.google.com/forms/d/e/123/viewform');
  assert.equal(optionalSafeUrlSchema.parse(''), null);
  assert.throws(() => optionalSafeUrlSchema.parse('javascript:alert(1)'));
});

test('passwordSchema enforces strong password rules', () => {
  assert.ok(passwordSchema.safeParse('Strong!Pass2026').success);
  assert.equal(passwordSchema.safeParse('weak').success, false);
  assert.equal(passwordSchema.safeParse('alllowercase123!').success, false);
  assert.equal(passwordSchema.safeParse('NoSpecialChar123').success, false);
});

test('loginSchema normalizes email', () => {
  const parsed = loginSchema.parse({ email: '  Admin@IJFMA.ORG ', password: 'secret' });
  assert.equal(parsed.email, 'admin@ijfma.org');
});

test('createVolumeSchema validates numeric year and volumeNumber', () => {
  const parsed = createVolumeSchema.parse({ volumeNumber: '1', publicationYear: '2026' });
  assert.equal(parsed.volumeNumber, 1);
  assert.equal(parsed.publicationYear, 2026);
  assert.equal(parsed.status, 'DRAFT');
  assert.equal(createVolumeSchema.safeParse({ volumeNumber: 0, publicationYear: 2026 }).success, false);
});

test('createIssueSchema requires valid uuid volumeId', () => {
  const invalid = createIssueSchema.safeParse({
    volumeId: 'bad-id',
    issueNumber: 1,
    title: 'Inaugural Issue',
    publicationYear: 2026,
  });
  assert.equal(invalid.success, false);
});

test('createArticleSchema accepts valid draft metadata and rejects short abstract', () => {
  const ok = createArticleSchema.safeParse({
    title: 'Cooperative Planning in Multi-Agent Systems',
    abstract: 'This study examines cooperative planning mechanisms across autonomous tool-using agents under partial observability.',
    articleType: 'ORIGINAL_RESEARCH',
    keywords: ['multi-agent systems', 'planning'],
  });
  assert.equal(ok.success, true);

  const bad = createArticleSchema.safeParse({
    title: 'Short Title',
    abstract: 'Too short',
  });
  assert.equal(bad.success, false);
});

test('updateJournalSettingsSchema validates Google Form URL safely', () => {
  assert.ok(
    updateJournalSettingsSchema.safeParse({
      googleFormUrl: 'https://forms.gle/exampleFormId',
    }).success,
  );
  assert.equal(
    updateJournalSettingsSchema.safeParse({
      googleFormUrl: 'data:text/html,<script>alert(1)</script>',
    }).success,
    false,
  );
});

test('updatePublisherSchema blocks javascript: socialLinks and createJournalSchema blocks reserved slugs', () => {
  assert.equal(
    updatePublisherSchema.safeParse({
      socialLinks: { x: 'javascript:alert(1)' },
    }).success,
    false,
  );
  assert.equal(
    updatePublisherSchema.safeParse({
      socialLinks: { x: 'https://x.com/xierf' },
    }).success,
    true,
  );
  assert.equal(
    createJournalSchema.safeParse({
      name: 'Compare Journal',
      acronym: 'CMP',
      standardAbbreviation: 'Comp. J.',
      slug: 'compare',
    }).success,
    false,
  );
});

test('strict delegation overrides, ORCID validation, and safeInternalPathSchema reject tampering', () => {
  assert.equal(
    createInvitationSchema.safeParse({
      email: 'editor@uni.edu',
      fullName: 'Dr. Editor',
      roleName: 'EDITORIAL_BOARD',
      permissionsOverride: { unknownPrivilegeFlag: true },
    }).success,
    false,
  );
  assert.equal(
    selfRegisterSchema.safeParse({
      role: 'AUTHOR',
      fullName: 'Dr. Author',
      email: 'author@uni.edu',
      password: 'Strong!Pass2026',
      orcid: 'https://evil.example/phish',
      termsAccepted: true,
    }).success,
    false,
  );
  assert.equal(safeInternalPathSchema.safeParse('/editorial?tab=tasks').success, true);
  assert.equal(safeInternalPathSchema.safeParse('//evil.example').success, false);
  assert.equal(safeInternalPathSchema.safeParse('javascript:alert(1)').success, false);
});
