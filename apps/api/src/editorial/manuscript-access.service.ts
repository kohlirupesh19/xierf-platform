import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { ManuscriptStatus, Prisma, ReviewerAssignmentStatus } from '@prisma/client';
import { getJournalRoles } from '../auth/guards';
import type { RequestAdminContext } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.module';
import { isGlobalAdmin, resolveEditorialDelegations, type EditorialDelegations } from './workflow';

export type ManuscriptAccessLevel = 'GLOBAL' | 'CHIEF' | 'EDITOR' | 'BOARD' | 'AUTHOR';

export interface ManuscriptAccess {
  level: ManuscriptAccessLevel;
  /** True only for the submitting author, who may revise, submit and withdraw. */
  isSubmittingAuthor: boolean;
  /** `null` in the author view, where no editorial capability applies. */
  delegations: EditorialDelegations | null;
}

interface PersonIdentity {
  id?: string;
  email?: string | null;
  orcid?: string | null;
}

interface AuthoredManuscript {
  authorId: string;
  coAuthors: unknown;
}

interface ScopedManuscript extends AuthoredManuscript {
  id: string;
  journalId: string;
  assignedEditorId: string | null;
  reviewModel: string;
}

export const EDITOR_LEVEL_ROLES = ['EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'];
export const EDITORIAL_STAFF_ROLES = ['CHIEF_EDITOR', ...EDITOR_LEVEL_ROLES, 'EDITORIAL_BOARD'];

/** Assignment states in which a reviewer may open the manuscript. Overdue reviewers can still finish. */
export const REVIEWER_READABLE_STATUSES: ReviewerAssignmentStatus[] = [
  'ACCEPTED',
  'IN_PROGRESS',
  'OVERDUE',
  'SUBMITTED',
];
const PENDING_REVIEW_STATUSES: ReviewerAssignmentStatus[] = ['ACCEPTED', 'IN_PROGRESS', 'OVERDUE'];

export const CONFLICT_OF_INTEREST_MESSAGE =
  'Conflict of interest: you are an author of this manuscript, so another editor must handle it.';

const normalizeEmail = (value: unknown): string =>
  typeof value === 'string' ? value.trim().toLowerCase() : '';
const normalizeOrcid = (value: unknown): string =>
  typeof value === 'string' ? value.replace(/^https?:\/\/orcid\.org\//i, '').trim().toUpperCase() : '';

/** Whether a person wrote the manuscript, as submitting author or as a listed co-author. */
export function isManuscriptAuthor(person: PersonIdentity, manuscript: AuthoredManuscript): boolean {
  if (person.id && person.id === manuscript.authorId) return true;
  const email = normalizeEmail(person.email);
  const orcid = normalizeOrcid(person.orcid);
  const coAuthors = Array.isArray(manuscript.coAuthors) ? manuscript.coAuthors : [];
  return coAuthors.some((entry) => {
    if (!entry || typeof entry !== 'object') return false;
    const coAuthor = entry as { email?: unknown; orcid?: unknown };
    return (
      (email !== '' && normalizeEmail(coAuthor.email) === email) ||
      (orcid !== '' && normalizeOrcid(coAuthor.orcid) === orcid)
    );
  });
}

/** Authority on one journal: platform-wide admin roles plus roles held on that journal only. */
export function effectiveRolesOnJournal(actor: RequestAdminContext, journalId: string): string[] {
  const platformRoles = actor.roles.filter((role) => isGlobalAdmin([role]));
  return [...platformRoles, ...getJournalRoles(actor, journalId)];
}

export function editorialLevelOnJournal(
  actor: RequestAdminContext,
  journalId: string,
): Exclude<ManuscriptAccessLevel, 'AUTHOR'> | null {
  const roles = effectiveRolesOnJournal(actor, journalId);
  if (isGlobalAdmin(roles)) return 'GLOBAL';
  if (roles.includes('CHIEF_EDITOR')) return 'CHIEF';
  if (roles.some((role) => EDITOR_LEVEL_ROLES.includes(role))) return 'EDITOR';
  if (roles.includes('EDITORIAL_BOARD')) return 'BOARD';
  return null;
}

/** Translates resolved access into the roles understood by the workflow state machine. */
export function workflowRolesFor(access: ManuscriptAccess): string[] {
  if (access.level === 'AUTHOR') return access.isSubmittingAuthor ? ['AUTHOR'] : [];
  if (access.level === 'GLOBAL') return ['SUPER_ADMIN'];
  if (access.level === 'CHIEF') return ['CHIEF_EDITOR'];
  return access.delegations?.canScreenManuscripts ? ['EDITOR'] : [];
}

@Injectable()
export class ManuscriptAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async delegationsFor(actor: RequestAdminContext, journalId: string): Promise<EditorialDelegations> {
    const membership = await this.prisma.userJournalAssignment.findUnique({
      where: { userId_journalId: { userId: actor.id, journalId } },
      select: { permissionsOverride: true },
    });
    return resolveEditorialDelegations(
      effectiveRolesOnJournal(actor, journalId),
      membership?.permissionsOverride as Record<string, unknown> | null,
    );
  }

  /**
   * Resolves how an actor may see a manuscript. Authorship is checked before any editorial role, so an
   * editor who is also an author only ever gets the author view of their own paper.
   */
  async resolve(actor: RequestAdminContext, manuscript: ScopedManuscript): Promise<ManuscriptAccess> {
    const isSubmittingAuthor = manuscript.authorId === actor.id;
    const level = editorialLevelOnJournal(actor, manuscript.journalId);

    if (isSubmittingAuthor || (level && (await this.isAuthor(actor, manuscript)))) {
      return { level: 'AUTHOR', isSubmittingAuthor, delegations: null };
    }
    if (!level) throw new ForbiddenException('You are not authorized to view this manuscript.');

    const delegations = await this.delegationsFor(actor, manuscript.journalId);
    if (!delegations.canViewAllManuscripts && manuscript.assignedEditorId !== actor.id) {
      throw new ForbiddenException('This manuscript is not assigned to you.');
    }
    if ((level === 'EDITOR' || level === 'BOARD') && manuscript.reviewModel !== 'OPEN') {
      await this.assertNotReviewing(actor.id, manuscript.id);
    }
    return { level, isSubmittingAuthor: false, delegations };
  }

  /** Editorial access only: authors are refused with an explicit conflict-of-interest error. */
  async resolveEditorial(
    actor: RequestAdminContext,
    manuscript: ScopedManuscript,
  ): Promise<ManuscriptAccess & { delegations: EditorialDelegations }> {
    const access = await this.resolve(actor, manuscript);
    if (!access.delegations) throw new ForbiddenException(CONFLICT_OF_INTEREST_MESSAGE);
    return { ...access, delegations: access.delegations };
  }

  async isAuthor(actor: RequestAdminContext, manuscript: AuthoredManuscript): Promise<boolean> {
    if (isManuscriptAuthor(actor, manuscript)) return true;
    const profile = await this.prisma.adminUser.findUnique({ where: { id: actor.id }, select: { orcid: true } });
    return isManuscriptAuthor({ orcid: profile?.orcid }, manuscript);
  }

  /** The editorial view names the authors and other reviewers, which would unblind an active reviewer. */
  private async assertNotReviewing(userId: string, manuscriptId: string): Promise<void> {
    const reviewing = await this.prisma.reviewerAssignment.count({
      where: { manuscriptId, reviewerId: userId, status: { in: REVIEWER_READABLE_STATUSES } },
    });
    if (reviewing > 0) {
      throw new ForbiddenException(
        'You are a reviewer of this manuscript. Open it from Assigned Reviews to keep the review anonymous.',
      );
    }
  }

  /** List filter: whole journals the actor may browse, plus individually assigned manuscripts. */
  async listFilter(actor: RequestAdminContext, journalId?: string): Promise<Prisma.ManuscriptWhereInput> {
    if (isGlobalAdmin(actor.roles)) return journalId ? { journalId } : {};

    const staffJournalIds = Object.keys(actor.journalRoles ?? {}).filter((id) =>
      editorialLevelOnJournal(actor, id),
    );
    if (journalId && !staffJournalIds.includes(journalId)) {
      throw new ForbiddenException('You do not have an editorial role on this journal.');
    }
    const scopedIds = journalId ? [journalId] : staffJournalIds;
    if (scopedIds.length === 0) {
      throw new ForbiddenException('Reviewers cannot browse journal manuscripts. Use Assigned Reviews instead.');
    }

    const delegations = await Promise.all(scopedIds.map((id) => this.delegationsFor(actor, id)));
    const fullViewIds = scopedIds.filter((_, index) => delegations[index].canViewAllManuscripts);
    return {
      journalId: { in: scopedIds },
      OR: [{ journalId: { in: fullViewIds } }, { assignedEditorId: actor.id }],
    };
  }

  /** Confirms an uploaded file is this author's own private, unused PDF before attaching it. */
  async assertAttachableManuscriptFile(mediaFileId: string | null | undefined, authorId: string): Promise<void> {
    if (!mediaFileId) return;
    const media = await this.prisma.mediaFile.findFirst({
      where: {
        id: mediaFileId,
        deletedAt: null,
        visibility: 'PRIVATE',
        mimeType: 'application/pdf',
        uploadedById: authorId,
        manuscriptVersions: { none: {} },
        articleFiles: { none: {} },
        reviewAttachments: { none: {} },
      },
      select: { id: true },
    });
    if (!media) {
      throw new BadRequestException('Upload the manuscript PDF again; that file cannot be attached to this submission.');
    }
  }
}

/** Moves a manuscript only if nobody else changed its status since it was read. */
export async function changeManuscriptStatus(
  tx: Prisma.TransactionClient,
  change: {
    manuscriptId: string;
    from: ManuscriptStatus;
    to: ManuscriptStatus;
    changedById: string;
    note: string | null;
    data?: Prisma.ManuscriptUpdateManyMutationInput;
  },
): Promise<void> {
  const moved = await tx.manuscript.updateMany({
    where: { id: change.manuscriptId, status: change.from },
    data: { ...change.data, status: change.to },
  });
  if (moved.count !== 1) {
    throw new ConflictException('This manuscript was updated by someone else. Reload it and try again.');
  }
  await tx.manuscriptStatusHistory.create({
    data: {
      manuscriptId: change.manuscriptId,
      fromStatus: change.from,
      toStatus: change.to,
      changedById: change.changedById,
      note: change.note,
    },
  });
}

/**
 * Marks the current review round complete once at least one report is in and no accepted reviewer still
 * owes one. Unanswered invitations do not hold the round open.
 */
export async function completeReviewRoundIfReady(
  tx: Prisma.TransactionClient,
  manuscriptId: string,
  changedById: string,
): Promise<void> {
  const manuscript = await tx.manuscript.findUniqueOrThrow({
    where: { id: manuscriptId },
    select: { status: true, currentVersion: true },
  });
  if (!['REVIEWER_INVITED', 'UNDER_REVIEW', 'RE_REVIEW'].includes(manuscript.status)) return;

  const round = { manuscriptId, roundNumber: manuscript.currentVersion };
  const [submitted, pending] = await Promise.all([
    tx.reviewerAssignment.count({ where: { ...round, status: 'SUBMITTED' } }),
    tx.reviewerAssignment.count({ where: { ...round, status: { in: PENDING_REVIEW_STATUSES } } }),
  ]);
  if (submitted === 0 || pending > 0) return;

  await changeManuscriptStatus(tx, {
    manuscriptId,
    from: manuscript.status,
    to: 'REVIEWS_RECEIVED',
    changedById,
    note: 'All outstanding peer reviews received',
  });
}
