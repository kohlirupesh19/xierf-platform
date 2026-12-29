import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import { assertJournalAccess, getAccessibleJournalIds, isGlobalPublisherManager } from '../auth/guards';
import type { RequestAdminContext } from './decorators';

export interface JournalScope {
  /** Roles that must be held on the target journal itself (never globally). */
  allowedRoles: string[];
  /** Open editorial task types on the target journal that also grant access. */
  allowedTaskTypes?: string[];
  /** Publisher-level content staff (CONTENT_ADMIN) may act across every journal. */
  contentAdminWide?: boolean;
}

const EDITOR_ROLES = ['CHIEF_EDITOR', 'JOURNAL_ADMIN', 'MANAGING_EDITOR', 'EDITOR'];
const SENIOR_ROLES = ['CHIEF_EDITOR', 'JOURNAL_ADMIN', 'MANAGING_EDITOR'];
const CONTENT_ROLES = ['CONTENT_ADMIN', 'CONTENT_EDITOR'];

/** Single source of truth for which journal roles/tasks unlock each admin surface. */
export const JOURNAL_SCOPES = {
  VOLUMES_ISSUES: { allowedRoles: EDITOR_ROLES, allowedTaskTypes: ['VOLUME_ISSUE'] },
  ARTICLES: { allowedRoles: EDITOR_ROLES, allowedTaskTypes: ['ARTICLE_CHECK'] },
  JOURNAL_LIST: { allowedRoles: [...EDITOR_ROLES, 'EDITORIAL_BOARD', ...CONTENT_ROLES], contentAdminWide: true },
  /** Creating, publishing, archiving, renaming or exporting a journal is reserved for publisher administrators. */
  JOURNAL_LIFECYCLE: { allowedRoles: [] },
  PUBLISH: { allowedRoles: SENIOR_ROLES },
  EDITORIAL_BOARD: { allowedRoles: SENIOR_ROLES, contentAdminWide: true },
  SPECIAL_ISSUES: { allowedRoles: SENIOR_ROLES, allowedTaskTypes: ['VOLUME_ISSUE'] },
  CALLS: { allowedRoles: [...SENIOR_ROLES, ...CONTENT_ROLES], contentAdminWide: true },
  MEDIA: {
    allowedRoles: [...EDITOR_ROLES, ...CONTENT_ROLES],
    allowedTaskTypes: ['ARTICLE_CHECK', 'CONTENT_PAGE', 'JOURNAL_POLICY', 'JOURNAL_MENU'],
    contentAdminWide: true,
  },
  SUPERVISORY_SUBMIT: { allowedRoles: EDITOR_ROLES },
  SUPERVISORY_READ: { allowedRoles: [...EDITOR_ROLES, 'EDITORIAL_BOARD'] },
  DASHBOARD: { allowedRoles: [...EDITOR_ROLES, 'EDITORIAL_BOARD', ...CONTENT_ROLES], contentAdminWide: true },
} satisfies Record<string, JournalScope>;

function isPublisherWideFor(actor: RequestAdminContext, scope: JournalScope): boolean {
  return (
    isGlobalPublisherManager(actor) ||
    Boolean(scope.contentAdminWide && actor.roles.includes('CONTENT_ADMIN'))
  );
}

/** Journal ids the actor may use for `scope`, or `null` when access is publisher-wide. */
export function accessibleJournalIds(actor: RequestAdminContext, scope: JournalScope): string[] | null {
  if (isPublisherWideFor(actor, scope)) return null;
  return getAccessibleJournalIds(actor, scope);
}

/** Records without a journal are legacy/platform-owned, so only publisher-wide staff may touch them. */
export function assertJournalScope(
  actor: RequestAdminContext,
  journalId: string | null | undefined,
  scope: JournalScope,
): void {
  if (isPublisherWideFor(actor, scope)) return;
  assertJournalAccess(actor, journalId, scope);
}

export type JournalWhere = { journalId?: string | { in: string[] } };

/** Prisma filter restricting a list query to journals the actor may see. */
export function journalScopeWhere(
  actor: RequestAdminContext,
  scope: JournalScope,
  requestedJournalId?: string,
): JournalWhere {
  if (requestedJournalId) {
    assertJournalScope(actor, requestedJournalId, scope);
    return { journalId: requestedJournalId };
  }
  const ids = accessibleJournalIds(actor, scope);
  return ids === null ? {} : { journalId: { in: ids } };
}

/**
 * Resolves the journal a new record belongs to. Falls back to the actor's only journal,
 * and refuses to guess when several (or none) are possible.
 */
export function resolveOwnedJournalId(
  actor: RequestAdminContext,
  scope: JournalScope,
  explicitJournalId: string | null | undefined,
): string {
  const ids = explicitJournalId ? null : accessibleJournalIds(actor, scope);
  const resolved = explicitJournalId ?? (ids?.length === 1 ? ids[0] : null);
  if (!resolved) {
    throw new BadRequestException('Select the journal this record belongs to (journalId is required).');
  }
  assertJournalScope(actor, resolved, scope);
  return resolved;
}

/** Rejects linking a record to a volume/issue/etc. owned by a different journal. */
export function assertSameJournal(
  expectedJournalId: string | null,
  relatedJournalId: string | null | undefined,
  relatedLabel: string,
): void {
  if ((relatedJournalId ?? null) !== expectedJournalId) {
    throw new BadRequestException(
      `Cross-journal mismatch: selected ${relatedLabel} belongs to a different journal.`,
    );
  }
}

/**
 * Ownership is fixed at creation: PATCH can never move a record into another journal. Legacy records with
 * no journal may be assigned one, and only publisher-wide staff can reach those in the first place.
 */
export function assertJournalUnchanged(
  currentJournalId: string | null,
  requestedJournalId: unknown,
): void {
  if (currentJournalId === null) return;
  if (requestedJournalId !== undefined && (requestedJournalId ?? null) !== currentJournalId) {
    throw new ForbiddenException('A record cannot be moved to a different journal.');
  }
}

export function emergencyReasonFrom(req: Request): string | undefined {
  const raw = req.headers['x-emergency-intervention'];
  return typeof raw === 'string' ? raw : undefined;
}
