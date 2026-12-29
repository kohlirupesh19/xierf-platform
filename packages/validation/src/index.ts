import { z } from 'zod';

/**
 * Standard DOI syntax (Crossref/ISO 26324 pattern).
 * Format check only — does not assert registration status.
 */
export const DOI_REGEX = /^10\.\d{4,9}\/[-._;()/:A-Z0-9]+$/i;
export const ORCID_URL_REGEX = /^https:\/\/orcid\.org\/\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;
export const ORCID_ID_REGEX = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const safeHttpUrlSchema = z
  .string()
  .trim()
  .url('Must be a valid URL')
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Only http:// and https:// URLs are permitted');

export const submissionTargetSchema = z
  .string()
  .trim()
  .refine((val) => {
    // Allow plain email address (e.g., submissions@xierf.org)
    if (z.string().email().safeParse(val).success) return true;
    // Allow mailto: or safe http(s):// URL
    try {
      const parsed = new URL(val);
      return (
        parsed.protocol === 'mailto:' ||
        parsed.protocol === 'https:' ||
        parsed.protocol === 'http:'
      );
    } catch {
      return false;
    }
  }, 'Must be a valid submission email address (e.g., submissions@xierf.org) or safe URL');

export const optionalSubmissionTargetSchema = z
  .union([submissionTargetSchema, z.literal(''), z.null(), z.undefined()])
  .transform((val) => (val && val.trim().length > 0 ? val.trim() : null));

export const optionalSafeUrlSchema = z
  .union([safeHttpUrlSchema, z.literal(''), z.null(), z.undefined()])
  .transform((val) => (val && val.trim().length > 0 ? val.trim() : null));

export const optionalEmailSchema = z
  .union([z.string().trim().email('Must be a valid email address'), z.literal(''), z.null(), z.undefined()])
  .transform((val) => (val && val.trim().length > 0 ? val.trim().toLowerCase() : null));

export const optionalDoiSchema = z
  .union([
    z
      .string()
      .trim()
      .regex(DOI_REGEX, 'DOI must follow the standard format (e.g., 10.12345/ijfma.2026.001)'),
    z.literal(''),
    z.null(),
    z.undefined(),
  ])
  .transform((val) => (val && val.trim().length > 0 ? val.trim() : null));

export const ISO_DATE_INPUT_REGEX = /^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

export const RESERVED_JOURNAL_SLUGS = new Set([
  'compare',
  'new',
  'api',
  'admin',
  'login',
  'preview',
  'policies',
  'search',
  'articles',
  'archives',
]);

export const safeInternalPathSchema = z
  .string()
  .trim()
  .max(300)
  .refine(
    (val) =>
      val.startsWith('/') &&
      !val.startsWith('//') &&
      !val.startsWith('/\\') &&
      !/[\r\n\x00-\x1f]/.test(val),
    'Must be a safe internal path starting with /',
  );

export const optionalSafeInternalPathSchema = z
  .union([safeInternalPathSchema, z.literal(''), z.null(), z.undefined()])
  .transform((val) => (val && val.trim().length > 0 ? val.trim() : null));

export const optionalOrcidSchema = z
  .union([
    z
      .string()
      .trim()
      .refine(
        (val) => ORCID_ID_REGEX.test(val) || ORCID_URL_REGEX.test(val),
        'ORCID must be 0000-0000-0000-0000 or https://orcid.org/0000-0000-0000-0000',
      ),
    z.literal(''),
    z.null(),
    z.undefined(),
  ])
  .transform((val) => (val && val.trim().length > 0 ? val.trim() : null));

export const editorialDelegationsOverrideSchema = z
  .object({
    canViewAllManuscripts: z.boolean().optional(),
    canScreenManuscripts: z.boolean().optional(),
    canAssignEditors: z.boolean().optional(),
    canInviteReviewers: z.boolean().optional(),
    canViewReviewReports: z.boolean().optional(),
    canSubmitRecommendations: z.boolean().optional(),
    canIssueFinalDecisions: z.boolean().optional(),
  })
  .strict();

export const optionalDateStringSchema = z
  .union([
    z
      .string()
      .trim()
      .refine(
        (val) => ISO_DATE_INPUT_REGEX.test(val) && !Number.isNaN(Date.parse(val)),
        'Invalid ISO date (expected YYYY-MM-DD or ISO-8601 timestamp)',
      ),
    z.literal(''),
    z.null(),
    z.undefined(),
  ])
  .transform((val) => (val && val.trim().length > 0 ? val.trim() : null));

const COMMON_WEAK_PASSWORDS = new Set([
  'password1234',
  'password1234!',
  'password@123',
  'admin1234567',
  'admin@123456',
  'welcome12345',
  'welcome@1234',
  'qwerty123456',
  'letmein12345',
  'changeme1234',
  'changeme@123',
  '123456789012',
  'xierf@123456',
  'xierf1234567',
  'ijfma@123456',
  'password!2024',
  'password!2025',
  'password!2026',
]);

export const passwordSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters long')
  .max(128, 'Password must not exceed 128 characters')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[0-9]/, 'Password must include at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character')
  .refine(
    (pw) => !COMMON_WEAK_PASSWORDS.has(pw.toLowerCase()),
    'This password is too common. Choose a unique passphrase.',
  );

export const ALL_ROLE_ENUM = z.enum([
  'SUPER_ADMIN',
  'PUBLISHER_ADMIN',
  'JOURNAL_ADMIN',
  'CHIEF_EDITOR',
  'MANAGING_EDITOR',
  'EDITOR',
  'EDITORIAL_BOARD',
  'CONTENT_ADMIN',
  'CONTENT_EDITOR',
  'READ_ONLY_AUDITOR',
  'REVIEWER',
  'AUTHOR',
]);

export const SELF_REGISTER_ROLE_ENUM = z.enum(['AUTHOR', 'REVIEWER']);

export const selfRegisterSchema = z.object({
  role: SELF_REGISTER_ROLE_ENUM,
  fullName: z.string().trim().min(2, 'Full name is required').max(140),
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, numbers, dots, underscores, and hyphens')
    .toLowerCase()
    .optional()
    .nullable(),
  password: passwordSchema,
  institution: z.string().trim().max(220).optional().nullable(),
  department: z.string().trim().max(180).optional().nullable(),
  country: z.string().trim().max(100).optional().nullable(),
  researchInterests: z.array(z.string().trim().min(1).max(80)).max(20).optional().default([]),
  subjectAreas: z.array(z.string().trim().min(1).max(100)).max(20).optional().default([]),
  orcid: optionalOrcidSchema,
  termsAccepted: z.literal(true, {
    errorMap: () => ({ message: 'You must accept the terms and privacy notice' }),
  }),
});

export const createInvitationSchema = z
  .object({
    email: z.string().trim().email('Enter a valid email address').toLowerCase(),
    fullName: z.string().trim().min(2).max(140),
    roleName: z.enum([
      'PUBLISHER_ADMIN',
      'JOURNAL_ADMIN',
      'CHIEF_EDITOR',
      'MANAGING_EDITOR',
      'EDITOR',
      'EDITORIAL_BOARD',
      'CONTENT_ADMIN',
      'CONTENT_EDITOR',
      'READ_ONLY_AUDITOR',
      'REVIEWER',
    ]),
    designation: z.string().trim().max(120).optional().nullable(),
    expertise: z.array(z.string().trim().min(1).max(80)).max(20).optional().default([]),
    journalId: z.string().uuid().optional().nullable(),
    permissionsOverride: editorialDelegationsOverrideSchema.optional().nullable(),
    appointmentStart: optionalDateStringSchema,
    appointmentEnd: optionalDateStringSchema,
    message: z.string().trim().max(1000).optional().nullable(),
    expiryDays: z.coerce.number().int().min(1).max(30).optional().default(7),
  })
  .refine(
    (d) =>
      !d.appointmentStart ||
      !d.appointmentEnd ||
      Date.parse(d.appointmentEnd) >= Date.parse(d.appointmentStart),
    { message: 'Appointment end date must be on or after start date', path: ['appointmentEnd'] },
  );

export const acceptInvitationSchema = z.object({
  token: z.string().min(24).max(256),
  password: passwordSchema.optional().nullable(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/)
    .toLowerCase()
    .optional()
    .nullable(),
  institution: z.string().trim().max(220).optional().nullable(),
  country: z.string().trim().max(100).optional().nullable(),
  orcid: optionalOrcidSchema,
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(140).optional(),
  institution: z.string().trim().max(220).optional().nullable(),
  department: z.string().trim().max(180).optional().nullable(),
  country: z.string().trim().max(100).optional().nullable(),
  biography: z.string().trim().max(3000).optional().nullable(),
  researchInterests: z.array(z.string().trim().min(1).max(80)).max(25).optional(),
  subjectAreas: z.array(z.string().trim().min(1).max(100)).max(25).optional(),
  orcid: optionalOrcidSchema,
  reviewerAvailable: z.boolean().optional(),
  maxActiveReviews: z.coerce.number().int().min(1).max(20).optional(),
});

export const usernameRecoveryRequestSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
});

export const usernameRecoveryVerifySchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
});

// --- Auth ---

export const loginSchema = z
  .object({
    identifier: z.string().trim().min(2, 'Enter your email or username').max(180).toLowerCase().optional(),
    email: z.string().trim().min(2, 'Enter your email or username').max(180).toLowerCase().optional(),
    password: z.string().min(1, 'Password is required').max(128),
    rememberMe: z.boolean().optional().default(false),
    totpCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Enter a 6-digit authenticator code')
      .optional(),
  })
  .refine((v) => Boolean(v.identifier || v.email), {
    message: 'Email address or username is required',
    path: ['identifier'],
  });

export const verifyChallengeOtpSchema = z.object({
  challengeId: z.string().uuid('Invalid verification challenge').optional(),
  code: z.string().trim().min(6, 'Enter your verification code').max(16),
  method: z.enum(['EMAIL_OTP', 'TOTP', 'RECOVERY_CODE']).optional(),
});

export const resendChallengeOtpSchema = z.object({
  challengeId: z.string().uuid('Invalid verification challenge').optional(),
});

export const sendEmailVerificationSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase().optional(),
});

export const verifyEmailOtpSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(6).max(256),
  email: z.string().trim().email('Enter a valid email address').toLowerCase().optional(),
  newPassword: passwordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordSchema,
});

export const mfaDisableSchema = z.object({
  currentPassword: z.string().max(128).optional(),
  totpCode: z.string().trim().regex(/^\d{6}$/).optional(),
  method: z.enum(['EMAIL_OTP', 'TOTP']).optional(),
});

export const securitySettingsSchema = z.object({
  mfaPolicyMode: z
    .enum(['OPTIONAL', 'ALL_USERS', 'ADMINS_ONLY', 'SUPER_ADMINS_ONLY', 'SELECTED_ROLES'])
    .optional(),
  mfaRequiredRoles: z.array(ALL_ROLE_ENUM).max(12).optional(),
  allowEmailOtp: z.boolean().optional(),
  allowTotp: z.boolean().optional(),
  otpExpirySeconds: z.coerce.number().int().min(120).max(900).optional(),
  otpResendCooldownSeconds: z.coerce.number().int().min(30).max(300).optional(),
  otpMaxAttempts: z.coerce.number().int().min(3).max(10).optional(),
  maxFailedLogins: z.coerce.number().int().min(3).max(15).optional(),
  lockoutMinutes: z.coerce.number().int().min(5).max(1440).optional(),
  sessionIdleMinutes: z.coerce.number().int().min(5).max(480).optional(),
  sessionAbsoluteHours: z.coerce.number().int().min(1).max(72).optional(),
  rememberMeDays: z.coerce.number().int().min(1).max(30).optional(),
  requireEmailVerification: z.boolean().optional(),
  passwordHistoryCount: z.coerce.number().int().min(0).max(12).optional(),
});

export const adminSecurityUserUpdateSchema = z.object({
  accountStatus: z
    .enum([
      'ACTIVE',
      'INVITED',
      'PENDING_VERIFICATION',
      'EMAIL_VERIFIED',
      'PENDING_APPROVAL',
      'SUSPENDED',
      'DEACTIVATED',
      'LOCKED',
      'RECOVERY_PENDING',
    ])
    .optional(),
  emailVerified: z.boolean().optional(),
  mustChangePassword: z.boolean().optional(),
  requireMfaReenroll: z.boolean().optional(),
  unlockAccount: z.boolean().optional(),
  revokeSessions: z.boolean().optional(),
  resetMfa: z.boolean().optional(),
});

export const createAdminUserSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Username may contain letters, numbers, dots, underscores, and hyphens')
    .toLowerCase()
    .optional()
    .nullable(),
  fullName: z.string().trim().min(2).max(120),
  password: passwordSchema,
  roles: z.array(ALL_ROLE_ENUM).min(1, 'Assign at least one role').max(12),
  journalIds: z.array(z.string().uuid()).max(200).optional().default([]),
  emailVerified: z.boolean().optional(),
  sendVerificationEmail: z.boolean().optional(),
});

export const updateAdminUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/)
    .toLowerCase()
    .optional()
    .nullable(),
  isActive: z.boolean().optional(),
  emailVerified: z.boolean().optional(),
  accountStatus: z
    .enum([
      'ACTIVE',
      'INVITED',
      'PENDING_VERIFICATION',
      'EMAIL_VERIFIED',
      'PENDING_APPROVAL',
      'SUSPENDED',
      'DEACTIVATED',
      'LOCKED',
      'RECOVERY_PENDING',
    ])
    .optional(),
  roles: z.array(ALL_ROLE_ENUM).min(1).max(12).optional(),
});

// --- Volumes ---

export const volumeStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']);

export const createVolumeSchema = z.object({
  journalId: z.string().uuid().optional().nullable(),
  volumeNumber: z.coerce.number().int().min(1).max(9999),
  publicationYear: z.coerce.number().int().min(1900).max(2200),
  title: z.string().trim().max(200).optional().nullable(),
  description: z.string().trim().max(4000).optional().nullable(),
  coverImageId: z.string().uuid().optional().nullable(),
  startDate: optionalDateStringSchema,
  endDate: optionalDateStringSchema,
  status: volumeStatusSchema.default('DRAFT'),
});

export const updateVolumeSchema = createVolumeSchema.partial();

// --- Issues ---

export const issueStatusSchema = z.enum(['DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED']);

export const createIssueSchema = z.object({
  journalId: z.string().uuid().optional().nullable(),
  volumeId: z.string().uuid('Select a valid volume'),
  specialIssueId: z.string().uuid().optional().nullable(),
  issueNumber: z.coerce.number().int().min(1).max(99),
  title: z.string().trim().min(2, 'Issue title is required').max(250),
  slug: z.string().trim().regex(SLUG_REGEX, 'Slug must use lowercase letters, numbers, and hyphens').max(180).optional(),
  publicationYear: z.coerce.number().int().min(1900).max(2200),
  publicationDate: optionalDateStringSchema,
  description: z.string().trim().max(5000).optional().nullable(),
  editorialNote: z.string().trim().max(10000).optional().nullable(),
  coverImageId: z.string().uuid().optional().nullable(),
  issueDoi: optionalDoiSchema,
  isSpecialIssue: z.boolean().default(false),
  status: z.enum(['DRAFT', 'SCHEDULED', 'ARCHIVED']).default('DRAFT'),
});

export const updateIssueSchema = createIssueSchema.partial();

export const reorderIssueArticlesSchema = z.object({
  articleIds: z.array(z.string().uuid()).min(1).max(500),
});

export const addArticleToIssueSchema = z.object({
  articleId: z.string().uuid(),
  displayOrder: z.coerce.number().int().min(0).optional(),
});

// --- Articles ---

export const articleTypeSchema = z.enum([
  'ORIGINAL_RESEARCH',
  'REVIEW_ARTICLE',
  'SYSTEMATIC_LITERATURE_REVIEW',
  'SURVEY_ARTICLE',
  'SHORT_COMMUNICATION',
  'TECHNICAL_NOTE',
  'PERSPECTIVE_ARTICLE',
]);

export const articleStatusSchema = z.enum([
  'DRAFT',
  'UNDER_PREPARATION',
  'READY_FOR_PUBLICATION',
  'PUBLISHED',
  'UNPUBLISHED',
  'ARCHIVED',
  'RETRACTED',
]);

export const articleEditorialStatusSchema = z.enum([
  'DRAFT',
  'UNDER_PREPARATION',
  'READY_FOR_PUBLICATION',
  'ACCEPTED',
  'TYPESETTING',
  'COMPLETED',
]);

export const articleAuthorInputSchema = z.object({
  fullName: z.string().trim().min(2, 'Author name is required').max(180),
  affiliation: z.string().trim().max(300).optional().nullable(),
  country: z.string().trim().max(120).optional().nullable(),
  email: optionalEmailSchema,
  orcid: z
    .union([
      z
        .string()
        .trim()
        .refine(
          (val) => ORCID_ID_REGEX.test(val) || ORCID_URL_REGEX.test(val),
          'ORCID must be 0000-0000-0000-0000 or https://orcid.org/0000-0000-0000-0000',
        ),
      z.literal(''),
      z.null(),
      z.undefined(),
    ])
    .transform((val) => (val && val.trim().length > 0 ? val.trim() : null)),
  isCorresponding: z.boolean().default(false),
  authorOrder: z.coerce.number().int().min(0).default(0),
});

export const articleReferenceInputSchema = z.object({
  order: z.coerce.number().int().min(1),
  citationText: z.string().trim().min(3).max(2000),
  doi: optionalDoiSchema,
  url: optionalSafeUrlSchema,
});

export const createArticleSchema = z.object({
  journalId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(5, 'Article title must be at least 5 characters').max(500),
  slug: z.string().trim().regex(SLUG_REGEX, 'Slug must use lowercase letters, numbers, and hyphens').max(200).optional(),
  articleType: articleTypeSchema.default('ORIGINAL_RESEARCH'),
  abstract: z.string().trim().min(20, 'Abstract must be at least 20 characters').max(15000),
  keywords: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  subjectCategory: z.string().trim().max(180).optional().nullable(),
  editorialStatus: articleEditorialStatusSchema.default('DRAFT'),
  volumeId: z.string().uuid().optional().nullable(),
  issueId: z.string().uuid().optional().nullable(),
  publicationYear: z.coerce.number().int().min(1900).max(2200).optional().nullable(),
  publicationDate: optionalDateStringSchema,
  receivedDate: optionalDateStringSchema,
  revisedDate: optionalDateStringSchema,
  acceptedDate: optionalDateStringSchema,
  pageRange: z.string().trim().max(40).optional().nullable(),
  articleNumber: z.string().trim().max(40).optional().nullable(),
  doi: optionalDoiSchema,
  license: z.string().trim().max(180).optional().nullable(),
  copyrightStatement: z.string().trim().max(1000).optional().nullable(),
  fundingStatement: z.string().trim().max(3000).optional().nullable(),
  conflictOfInterest: z.string().trim().max(3000).optional().nullable(),
  acknowledgements: z.string().trim().max(3000).optional().nullable(),
  authorContributions: z.string().trim().max(3000).optional().nullable(),
  dataAvailability: z.string().trim().max(3000).optional().nullable(),
  ethicsStatement: z.string().trim().max(3000).optional().nullable(),
  aiDisclosure: z.string().trim().max(3000).optional().nullable(),
  mainPdfId: z.string().uuid().optional().nullable(),
  thumbnailImageId: z.string().uuid().optional().nullable(),
  authors: z.array(articleAuthorInputSchema).max(100).default([]),
  references: z.array(articleReferenceInputSchema).max(500).default([]),
});

export const updateArticleSchema = createArticleSchema.partial().extend({
  changeReason: z.string().trim().max(500).optional(),
  confirmSubstantiveChange: z.boolean().optional(),
});

// --- Editorial Board ---

export const editorialRoleSchema = z.enum([
  'EDITOR_IN_CHIEF',
  'ASSOCIATE_EDITOR_IN_CHIEF',
  'MANAGING_EDITOR',
  'ASSOCIATE_EDITOR',
  'EDITORIAL_BOARD_MEMBER',
  'INTERNATIONAL_ADVISORY_BOARD',
  'TECHNICAL_EDITOR',
]);

export const createEditorialMemberSchema = z.object({
  fullName: z.string().trim().min(2).max(180),
  photoFileId: z.string().uuid().optional().nullable(),
  academicDesignation: z.string().trim().max(180).optional().nullable(),
  department: z.string().trim().max(220).optional().nullable(),
  institution: z.string().trim().max(250).optional().nullable(),
  country: z.string().trim().max(120).optional().nullable(),
  biography: z.string().trim().max(4000).optional().nullable(),
  researchInterests: z.array(z.string().trim().min(1).max(100)).max(25).default([]),
  orcidUrl: optionalSafeUrlSchema,
  institutionalProfileUrl: optionalSafeUrlSchema,
  publicEmail: optionalEmailSchema,
  role: editorialRoleSchema,
  displayOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
  isPublished: z.boolean().default(false),
});

export const updateEditorialMemberSchema = createEditorialMemberSchema.partial();

export const reorderEditorialMembersSchema = z.object({
  orderedIds: z.array(z.string().uuid()).min(1).max(500),
});

// --- Pages ---

export const pageCategorySchema = z.enum(['ABOUT', 'ETHICS', 'AUTHOR', 'POLICY', 'GENERAL']);

export const createPageSchema = z.object({
  slug: z.string().trim().regex(SLUG_REGEX, 'Slug must use lowercase letters, numbers, and hyphens').max(140),
  title: z.string().trim().min(2).max(220),
  category: pageCategorySchema.default('POLICY'),
  summary: z.string().trim().max(600).optional().nullable(),
  contentHtml: z.string().max(200000),
  seoTitle: z.string().trim().max(160).optional().nullable(),
  seoDescription: z.string().trim().max(320).optional().nullable(),
  displayOrder: z.coerce.number().int().min(0).default(0),
  isPublished: z.boolean().default(false),
});

export const updatePageSchema = createPageSchema.partial();

// --- Announcements ---

export const announcementTypeSchema = z.enum([
  'CALL_FOR_PAPERS',
  'NEW_ISSUE_PUBLISHED',
  'SPECIAL_ISSUE',
  'CONFERENCE_WORKSHOP',
  'EDITORIAL_ANNOUNCEMENT',
  'SUBMISSION_DEADLINE',
]);

export const createAnnouncementSchema = z.object({
  type: announcementTypeSchema.default('EDITORIAL_ANNOUNCEMENT'),
  title: z.string().trim().min(3).max(240),
  description: z.string().trim().min(10).max(6000),
  imageFileId: z.string().uuid().optional().nullable(),
  linkUrl: optionalSafeUrlSchema,
  startsAt: optionalDateStringSchema,
  expiresAt: optionalDateStringSchema,
  priority: z.coerce.number().int().min(0).max(100).default(0),
  isPublished: z.boolean().default(false),
});

export const updateAnnouncementSchema = createAnnouncementSchema.partial();

// --- Journal Settings ---

export const updateJournalSettingsSchema = z.object({
  journalName: z.string().trim().min(3).max(220).optional(),
  journalAbbreviation: z.string().trim().min(2).max(20).optional(),
  tagline: z.string().trim().min(5).max(300).optional(),
  logoFileId: z.string().uuid().optional().nullable(),
  faviconFileId: z.string().uuid().optional().nullable(),
  journalEmail: optionalEmailSchema,
  editorialEmail: optionalEmailSchema,
  technicalEmail: optionalEmailSchema,
  institutionalAddress: z.string().trim().max(800).optional().nullable(),
  websiteUrl: optionalSafeUrlSchema,
  googleFormUrl: optionalSubmissionTargetSchema,
  issnPrint: z.string().trim().max(32).optional().nullable(),
  issnOnline: z.string().trim().max(32).optional().nullable(),
  publisherName: z.string().trim().max(200).optional().nullable(),
  indexingInfo: z.string().trim().max(2000).optional().nullable(),
  publicationFrequency: z.string().trim().max(120).optional(),
  language: z.string().trim().max(60).optional(),
  peerReviewModel: z.string().trim().max(120).optional(),
  openAccessStatement: z.string().trim().max(3000).optional(),
  copyrightStatement: z.string().trim().max(3000).optional(),
  licenseName: z.string().trim().max(160).optional(),
  licenseUrl: optionalSafeUrlSchema,
  apcFinalized: z.boolean().optional(),
  apcSubmissionFee: z.string().trim().max(120).optional().nullable(),
  apcAmount: z.string().trim().max(120).optional().nullable(),
  apcCurrency: z.string().trim().max(16).optional().nullable(),
  apcWaiverPolicy: z.string().trim().max(3000).optional().nullable(),
  apcDiscountPolicy: z.string().trim().max(3000).optional().nullable(),
  apcRefundPolicy: z.string().trim().max(3000).optional().nullable(),
  apcPaymentInstructions: z.string().trim().max(3000).optional().nullable(),
  specialIssuesEnabled: z.boolean().optional(),
  socialLinks: z
    .record(z.string().trim().min(1).max(40), safeHttpUrlSchema)
    .refine((obj) => Object.keys(obj).length <= 20, 'Maximum 20 social links')
    .optional(),
  footerDescription: z.string().trim().max(1200).optional().nullable(),
  seoDefaultTitle: z.string().trim().max(160).optional().nullable(),
  seoDefaultDescription: z.string().trim().max(320).optional().nullable(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type CreateVolumeInput = z.infer<typeof createVolumeSchema>;
export type UpdateVolumeInput = z.infer<typeof updateVolumeSchema>;
export type CreateIssueInput = z.infer<typeof createIssueSchema>;
export type UpdateIssueInput = z.infer<typeof updateIssueSchema>;
export type CreateArticleInput = z.infer<typeof createArticleSchema>;
export type UpdateArticleInput = z.infer<typeof updateArticleSchema>;
export type CreateEditorialMemberInput = z.infer<typeof createEditorialMemberSchema>;
export type CreatePageInput = z.infer<typeof createPageSchema>;
export type CreateAnnouncementInput = z.infer<typeof createAnnouncementSchema>;
export type UpdateJournalSettingsInput = z.infer<typeof updateJournalSettingsSchema>;

// =========================================================
// MULTI-JOURNAL PUBLISHER VALIDATION SCHEMAS
// =========================================================

export const updatePublisherSchema = z.object({
  name: z.string().trim().min(2).max(220).optional(),
  shortName: z.string().trim().max(40).optional().nullable(),
  tagline: z.string().trim().max(320).optional().nullable(),
  description: z.string().trim().max(4000).optional().nullable(),
  logoFileId: z.string().uuid().optional().nullable(),
  address: z.string().trim().max(1000).optional().nullable(),
  generalEmail: optionalEmailSchema,
  technicalEmail: optionalEmailSchema,
  phone: z.string().trim().max(80).optional().nullable(),
  websiteUrl: optionalSafeUrlSchema,
  footerDescription: z.string().trim().max(1200).optional().nullable(),
  defaultLanguage: z.string().trim().max(60).optional(),
  defaultTimezone: z.string().trim().max(80).optional(),
  seoDefaultTitle: z.string().trim().max(180).optional().nullable(),
  seoDefaultDescription: z.string().trim().max(360).optional().nullable(),
  socialLinks: z
    .record(z.string().trim().min(1).max(40), safeHttpUrlSchema)
    .refine((obj) => Object.keys(obj).length <= 20, 'Maximum 20 social links')
    .optional(),
});

export const journalStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']);

export const createJournalSchema = z.object({
  name: z.string().trim().min(3).max(240),
  acronym: z.string().trim().min(2).max(24).toUpperCase(),
  standardAbbreviation: z.string().trim().min(2).max(160),
  slug: z
    .string()
    .trim()
    .regex(SLUG_REGEX, 'Slug must use lowercase letters, numbers, and hyphens')
    .max(120)
    .refine((s) => !RESERVED_JOURNAL_SLUGS.has(s), 'This slug is reserved by a system route'),
  shortDescription: z.string().trim().max(800).optional().nullable(),
  fullDescription: z.string().trim().max(10000).optional().nullable(),
  aims: z.string().trim().max(6000).optional().nullable(),
  scope: z.string().trim().max(10000).optional().nullable(),
  subjectCategories: z.array(z.string().trim().min(1).max(120)).max(25).default([]),
  keywords: z.array(z.string().trim().min(1).max(100)).max(40).default([]),
  logoFileId: z.string().uuid().optional().nullable(),
  coverImageId: z.string().uuid().optional().nullable(),
  issnPrint: z.string().trim().max(32).optional().nullable(),
  issnOnline: z.string().trim().max(32).optional().nullable(),
  coden: z.string().trim().max(32).optional().nullable(),
  doiPrefix: z.string().trim().max(64).optional().nullable(),
  publicationLanguage: z.string().trim().max(60).optional().nullable(),
  publicationFrequency: z.string().trim().max(120).optional().nullable(),
  publishingModel: z.string().trim().max(120).optional().nullable(),
  peerReviewModel: z.string().trim().max(120).optional().nullable(),
  copyrightPolicy: z.string().trim().max(4000).optional().nullable(),
  licenseName: z.string().trim().max(220).optional().nullable(),
  licenseUrl: optionalSafeUrlSchema,
  archivingPolicy: z.string().trim().max(2000).optional().nullable(),
  indexingInfo: z.string().trim().max(3000).optional().nullable(),
  acceptedArticleTypes: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  editorInChiefName: z.string().trim().max(180).optional().nullable(),
  managingEditorName: z.string().trim().max(180).optional().nullable(),
  editorialEmail: optionalEmailSchema,
  contactInfo: z.string().trim().max(1000).optional().nullable(),
  websiteUrl: optionalSafeUrlSchema,
  googleFormUrl: optionalSubmissionTargetSchema,
  submissionsEnabled: z.boolean().default(true),
  submissionInstructions: z.string().trim().max(6000).optional().nullable(),
  submissionNotice: z.string().trim().max(1000).optional().nullable(),
  apcFinalized: z.boolean().default(false),
  apcSubmissionFee: z.string().trim().max(120).optional().nullable(),
  apcAmount: z.string().trim().max(120).optional().nullable(),
  apcCurrency: z.string().trim().max(16).optional().nullable(),
  apcWaiverPolicy: z.string().trim().max(2000).optional().nullable(),
  apcDiscountPolicy: z.string().trim().max(2000).optional().nullable(),
  apcRefundPolicy: z.string().trim().max(2000).optional().nullable(),
  apcPaymentInstructions: z.string().trim().max(2000).optional().nullable(),
  specialIssuesEnabled: z.boolean().default(true),
  displayOrder: z.coerce.number().int().min(0).default(0),
  seoTitle: z.string().trim().max(180).optional().nullable(),
  seoDescription: z.string().trim().max(360).optional().nullable(),
});

export const updateJournalSchema = createJournalSchema.partial();

export const createSpecialIssueSchema = z.object({
  journalId: z.string().uuid(),
  title: z.string().trim().min(3).max(260),
  slug: z.string().trim().regex(SLUG_REGEX, 'Slug must use lowercase letters, numbers, and hyphens').max(160),
  guestEditors: z.string().trim().max(600).optional().nullable(),
  description: z.string().trim().max(6000).optional().nullable(),
  aimsAndScope: z.string().trim().max(6000).optional().nullable(),
  keywords: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  submissionDeadline: optionalDateStringSchema,
  submissionInstructions: z.string().trim().max(4000).optional().nullable(),
  submissionUrl: optionalSafeUrlSchema,
  bannerFileId: z.string().uuid().optional().nullable(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'CLOSED', 'ARCHIVED']).default('DRAFT'),
});

export const updateSpecialIssueSchema = createSpecialIssueSchema.partial();

export const createCallForPapersSchema = z.object({
  journalId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(3).max(260),
  slug: z.string().trim().regex(SLUG_REGEX, 'Slug must use lowercase letters, numbers, and hyphens').max(160),
  description: z.string().trim().max(6000).optional().nullable(),
  researchTopics: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
  guestEditors: z.string().trim().max(600).optional().nullable(),
  submissionDeadline: optionalDateStringSchema,
  submissionUrl: optionalSafeUrlSchema,
  status: z.enum(['DRAFT', 'PUBLISHED', 'CLOSED', 'ARCHIVED']).default('DRAFT'),
});

export const updateCallForPapersSchema = createCallForPapersSchema.partial();

export const assignUserJournalsSchema = z.object({
  journalIds: z.array(z.string().uuid()).max(200),
});

export const editorialAssignmentSchema = z.object({
  journalId: z.string().uuid(),
  role: editorialRoleSchema,
  displayOrder: z.coerce.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
  isPublished: z.boolean().default(true),
  appointmentStart: optionalDateStringSchema,
  appointmentEnd: optionalDateStringSchema,
});
