import type { ManuscriptStatus, ReviewModel } from '@prisma/client';

/**
 * Valid state-machine transitions for the academic manuscript lifecycle.
 * Frontend buttons MUST never bypass this server-side matrix.
 */
export const ALLOWED_TRANSITIONS: Record<ManuscriptStatus, ManuscriptStatus[]> = {
  DRAFT: ['SUBMITTED', 'WITHDRAWN'],
  SUBMITTED: ['VALIDATION', 'INITIAL_SCREENING', 'WITHDRAWN'],
  VALIDATION: ['INITIAL_SCREENING', 'AWAITING_EDITOR', 'REVISION_REQUESTED', 'REJECTED', 'WITHDRAWN'],
  INITIAL_SCREENING: ['AWAITING_EDITOR', 'EDITOR_ASSIGNED', 'REVIEWER_SELECTION', 'REJECTED', 'WITHDRAWN'],
  AWAITING_EDITOR: ['EDITOR_ASSIGNED', 'REJECTED', 'WITHDRAWN'],
  EDITOR_ASSIGNED: ['REVIEWER_SELECTION', 'INITIAL_SCREENING', 'EDITORIAL_ASSESSMENT', 'REJECTED', 'WITHDRAWN'],
  REVIEWER_SELECTION: ['REVIEWER_INVITED', 'EDITORIAL_ASSESSMENT', 'REJECTED', 'WITHDRAWN'],
  REVIEWER_INVITED: ['UNDER_REVIEW', 'REVIEWER_SELECTION', 'EDITORIAL_ASSESSMENT', 'WITHDRAWN'],
  UNDER_REVIEW: ['REVIEWS_RECEIVED', 'REVIEWER_INVITED', 'EDITORIAL_ASSESSMENT', 'WITHDRAWN'],
  REVIEWS_RECEIVED: ['EDITORIAL_ASSESSMENT', 'DECISION_PENDING', 'REVIEWER_INVITED', 'WITHDRAWN'],
  EDITORIAL_ASSESSMENT: ['DECISION_PENDING', 'REVIEWER_INVITED', 'REVISION_REQUESTED', 'ACCEPTED', 'REJECTED'],
  DECISION_PENDING: ['ACCEPTED', 'REJECTED', 'REVISION_REQUESTED', 'RE_REVIEW'],
  REVISION_REQUESTED: ['REVISED_SUBMITTED', 'WITHDRAWN', 'REJECTED'],
  REVISED_SUBMITTED: ['EDITORIAL_ASSESSMENT', 'RE_REVIEW', 'DECISION_PENDING', 'WITHDRAWN'],
  RE_REVIEW: ['REVIEWS_RECEIVED', 'EDITORIAL_ASSESSMENT', 'DECISION_PENDING', 'WITHDRAWN'],
  ACCEPTED: ['PRODUCTION'],
  REJECTED: [],
  WITHDRAWN: [],
  PRODUCTION: [],
};

export function canTransitionManuscript(
  from: ManuscriptStatus,
  to: ManuscriptStatus,
  actorRoles: string[],
): { allowed: boolean; reason?: string } {
  if (from === to) return { allowed: false, reason: 'Manuscript is already in that state.' };
  const validTargets = ALLOWED_TRANSITIONS[from] ?? [];
  if (!validTargets.includes(to)) {
    return { allowed: false, reason: `Cannot transition manuscript from ${from} to ${to}.` };
  }

  const isGlobal = actorRoles.some((r) => ['SUPER_ADMIN', 'PUBLISHER_ADMIN'].includes(r));
  const isChief = actorRoles.includes('CHIEF_EDITOR');
  const isEditor = actorRoles.some((r) => ['EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'].includes(r));
  const isAuthor = actorRoles.includes('AUTHOR');

  // Author-only transitions
  if (to === 'SUBMITTED' && from === 'DRAFT') {
    return isAuthor || isGlobal ? { allowed: true } : { allowed: false, reason: 'Only the author may submit a draft.' };
  }
  if (to === 'REVISED_SUBMITTED' && from === 'REVISION_REQUESTED') {
    return isAuthor || isGlobal ? { allowed: true } : { allowed: false, reason: 'Only the author may submit a revision.' };
  }
  if (to === 'WITHDRAWN') {
    return isAuthor || isChief || isGlobal
      ? { allowed: true }
      : { allowed: false, reason: 'Only the author or Chief Editor may withdraw a manuscript.' };
  }

  // Final decisions require Chief Editor or global admin
  if (['ACCEPTED', 'REJECTED', 'REVISION_REQUESTED', 'PRODUCTION'].includes(to)) {
    return isGlobal || isChief
      ? { allowed: true }
      : { allowed: false, reason: 'Final editorial decisions require Chief Editor or Super Admin authority.' };
  }

  // Operational editorial transitions require editor/chief/global
  if (isGlobal || isChief || isEditor) {
    return { allowed: true };
  }

  return { allowed: false, reason: 'You do not have permission to perform this workflow transition.' };
}

/**
 * Strips author identity fields when serving a manuscript to a reviewer under DOUBLE_ANONYMOUS review.
 */
export function anonymizeManuscriptForReviewer<
  T extends {
    reviewModel: string;
    author?: unknown;
    coAuthors?: unknown;
    coverLetter?: string | null;
    conflictDeclaration?: string | null;
  },
>(manuscript: T) {
  if (manuscript.reviewModel === 'OPEN') {
    return manuscript;
  }
  // DOUBLE_ANONYMOUS strips all author-identifying fields
  if (manuscript.reviewModel === 'DOUBLE_ANONYMOUS') {
    return {
      ...manuscript,
      author: undefined,
      coAuthors: [],
      coverLetter: null,
      conflictDeclaration: null,
      isAnonymized: true,
    };
  }
  return manuscript;
}

export function isGlobalAdmin(roles: string[]): boolean {
  return roles.some((r) => ['SUPER_ADMIN', 'PUBLISHER_ADMIN'].includes(r));
}

export function hasEditorialStaffRole(roles: string[]): boolean {
  return roles.some((r) =>
    [
      'SUPER_ADMIN',
      'PUBLISHER_ADMIN',
      'JOURNAL_ADMIN',
      'CHIEF_EDITOR',
      'MANAGING_EDITOR',
      'EDITOR',
      'EDITORIAL_BOARD',
    ].includes(r),
  );
}

export interface EditorialDelegations {
  canViewAllManuscripts: boolean;
  canScreenManuscripts: boolean;
  canInviteReviewers: boolean;
  canViewReviewReports: boolean;
  canSubmitRecommendations: boolean;
  canIssueFinalDecisions: boolean;
}

export function resolveEditorialDelegations(
  roles: string[],
  override: Record<string, unknown> | null | undefined,
): EditorialDelegations {
  if (isGlobalAdmin(roles) || roles.includes('CHIEF_EDITOR')) {
    return {
      canViewAllManuscripts: true,
      canScreenManuscripts: true,
      canInviteReviewers: true,
      canViewReviewReports: true,
      canSubmitRecommendations: true,
      canIssueFinalDecisions: true,
    };
  }
  const isEditorRole = roles.some((r) => ['EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'].includes(r));
  const ov = override ?? {};
  const bool = (key: string, fallback: boolean) =>
    typeof ov[key] === 'boolean' ? (ov[key] as boolean) : fallback;

  return {
    canViewAllManuscripts: bool('canViewAllManuscripts', isEditorRole),
    canScreenManuscripts: bool('canScreenManuscripts', isEditorRole),
    canInviteReviewers: bool('canInviteReviewers', isEditorRole),
    canViewReviewReports: bool('canViewReviewReports', true),
    canSubmitRecommendations: bool('canSubmitRecommendations', true),
    canIssueFinalDecisions: bool('canIssueFinalDecisions', false),
  };
}

const ASSESSED_STATUSES: ManuscriptStatus[] = [
  'REVIEWS_RECEIVED',
  'EDITORIAL_ASSESSMENT',
  'DECISION_PENDING',
  'REVISED_SUBMITTED',
  'RE_REVIEW',
];
const SCREENING_STATUSES: ManuscriptStatus[] = [
  'SUBMITTED',
  'VALIDATION',
  'INITIAL_SCREENING',
  'AWAITING_EDITOR',
  'EDITOR_ASSIGNED',
  'REVIEWER_SELECTION',
];

type EditorialDecisionOutcome = 'ACCEPTED' | 'REJECTED' | 'REVISION_REQUESTED';

const DECIDABLE_FROM: Record<EditorialDecisionOutcome, ManuscriptStatus[]> = {
  // Acceptance always follows an assessment; screening may only reject or ask for changes.
  ACCEPTED: ASSESSED_STATUSES,
  REVISION_REQUESTED: [...SCREENING_STATUSES, ...ASSESSED_STATUSES],
  REJECTED: [
    ...SCREENING_STATUSES,
    'REVIEWER_INVITED',
    'UNDER_REVIEW',
    ...ASSESSED_STATUSES,
    'REVISION_REQUESTED',
  ],
};

export function canIssueDecision(from: ManuscriptStatus, decision: EditorialDecisionOutcome): boolean {
  return DECIDABLE_FROM[decision].includes(from);
}

export const REVIEWER_INVITABLE_STATUSES: ManuscriptStatus[] = [
  'INITIAL_SCREENING',
  'EDITOR_ASSIGNED',
  'REVIEWER_SELECTION',
  'REVIEWER_INVITED',
  'UNDER_REVIEW',
  'REVIEWS_RECEIVED',
  'EDITORIAL_ASSESSMENT',
  'REVISED_SUBMITTED',
  'RE_REVIEW',
];

/** Manuscript states in which reviewers may still accept an invitation or file a report. */
export const REVIEW_OPEN_STATUSES: ManuscriptStatus[] = [
  'REVIEWER_INVITED',
  'UNDER_REVIEW',
  'REVIEWS_RECEIVED',
  'EDITORIAL_ASSESSMENT',
  'RE_REVIEW',
];

/** Status a manuscript moves to when a reviewer is invited, or `null` to leave it unchanged. */
export function statusAfterReviewerInvited(from: ManuscriptStatus): ManuscriptStatus | null {
  if (from === 'REVISED_SUBMITTED') return 'RE_REVIEW';
  const startsReview: ManuscriptStatus[] = [
    'INITIAL_SCREENING',
    'EDITOR_ASSIGNED',
    'REVIEWER_SELECTION',
    'REVIEWS_RECEIVED',
    'EDITORIAL_ASSESSMENT',
  ];
  return startsReview.includes(from) ? 'REVIEWER_INVITED' : null;
}

/**
 * Maps a journal's free-text peer-review description to a review model. Unclear wording falls back to the
 * strictest model, and "open access" says nothing about reviewer or author identity.
 */
export function resolveReviewModel(description: string | null | undefined): ReviewModel {
  const text = (description ?? '').toLowerCase();
  if (/double|triple/.test(text)) return 'DOUBLE_ANONYMOUS';
  if (/single/.test(text)) return 'SINGLE_ANONYMOUS';
  if (/^\s*open\s*$|open[\s-]+(peer[\s-]*)?review|open[\s-]+identit/.test(text)) return 'OPEN';
  return 'DOUBLE_ANONYMOUS';
}
