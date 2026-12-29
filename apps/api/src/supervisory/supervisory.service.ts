import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  MessageVisibility,
  Prisma,
  ReviewMode,
  ReviewPriority,
  ReviewRequestStatus,
  ReviewResourceType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { MailerService } from '../mailer/mailer.module';
import { getJournalRoles, isGlobalPublisherManager } from '../auth/guards';
import type { RequestAdminContext } from '../common/decorators';
import { JOURNAL_SCOPES, assertJournalScope } from '../common/journal-scope';
import { sha256Hex } from '../common/security';
import { substantiveChanges } from './approval-snapshot';

const MIN_EMERGENCY_REASON_LENGTH = 10;
const OPEN_REVIEW_STATUSES: ReviewRequestStatus[] = [
  'DRAFT',
  'SUBMITTED',
  'PENDING_REVIEW',
  'UNDER_REVIEW',
  'CHANGES_REQUESTED',
  'RESUBMITTED',
];
const AWAITING_DECISION: ReviewRequestStatus[] = ['SUBMITTED', 'PENDING_REVIEW', 'UNDER_REVIEW', 'RESUBMITTED'];
const INACTIVE_REVIEW_STATUSES: ReviewRequestStatus[] = ['DRAFT', 'WITHDRAWN', 'SUPERSEDED'];

type EffectiveDecision = 'APPROVE' | 'REQUEST_CHANGES' | 'UNDER_REVIEW' | 'ESCALATE';

/** Which current statuses each supervisory decision may be applied to. */
export const DECISION_PRECONDITIONS: Record<EffectiveDecision, ReviewRequestStatus[]> = {
  APPROVE: AWAITING_DECISION,
  // An approval can be withdrawn by asking for changes.
  REQUEST_CHANGES: [...AWAITING_DECISION, 'CHANGES_REQUESTED', 'APPROVED'],
  UNDER_REVIEW: ['SUBMITTED', 'PENDING_REVIEW', 'RESUBMITTED', 'UNDER_REVIEW'],
  ESCALATE: [...AWAITING_DECISION, 'CHANGES_REQUESTED'],
};

const CONCURRENT_UPDATE_MESSAGE =
  'This review was updated by someone else. Reload it and check the latest version before continuing.';

const DEFAULT_DEADLINE_DAYS: Record<ReviewResourceType, number> = {
  VOLUME: 5,
  ISSUE: 5,
  ARTICLE: 5,
  SPECIAL_ISSUE: 7,
  CALL_FOR_PAPERS: 5,
  JOURNAL_PAGE: 5,
  JOURNAL_POLICY: 7,
  JOURNAL_NAVIGATION: 5,
  JOURNAL_ANNOUNCEMENT: 3,
  JOURNAL_PROFILE: 5,
  EDITORIAL_BOARD: 5,
};

function computeChangedFields(
  prev: Record<string, unknown> | null,
  next: Record<string, unknown>,
): string[] {
  if (!prev) return Object.keys(next);
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
  const changed: string[] = [];
  for (const k of keys) {
    if (['updatedAt', 'createdAt', 'archivedAt'].includes(k)) continue;
    if (JSON.stringify(prev[k] ?? null) !== JSON.stringify(next[k] ?? null)) {
      changed.push(k);
    }
  }
  return changed;
}

function makeReferenceCode(resourceType: ReviewResourceType): string {
  const year = new Date().getUTCFullYear();
  const short = resourceType.slice(0, 3).toUpperCase();
  const rand = randomBytes(4).toString('hex').toUpperCase();
  const ts = String(Date.now()).slice(-4);
  return `REV-${year}-${short}-${ts}${rand}`;
}

@Injectable()
export class SupervisoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mailer: MailerService,
    private readonly config: ConfigService,
  ) {}

  private adminUrl(path: string): string {
    const base = (this.config.get<string>('ADMIN_APP_URL') || 'http://localhost:3001').replace(/\/$/, '');
    return `${base}${path.startsWith('/') ? path : `/${path}`}`;
  }

  async getEffectivePolicy(
    journalId: string | null | undefined,
    resourceType: ReviewResourceType,
  ): Promise<{ reviewMode: ReviewMode; requireReasonOnReject: boolean; defaultDeadlineDays: number; source: 'JOURNAL_OVERRIDE' | 'GLOBAL_DEFAULT' | 'FALLBACK' }> {
    if (journalId) {
      const override = await this.prisma.supervisoryPolicy.findFirst({
        where: { journalId, resourceType },
      });
      if (override) {
        return {
          reviewMode: override.reviewMode,
          requireReasonOnReject: override.requireReasonOnReject,
          defaultDeadlineDays: override.defaultDeadlineDays,
          source: 'JOURNAL_OVERRIDE',
        };
      }
    }
    const global = await this.prisma.supervisoryPolicy.findFirst({
      where: { journalId: null, resourceType },
    });
    if (global) {
      return {
        reviewMode: global.reviewMode,
        requireReasonOnReject: global.requireReasonOnReject,
        defaultDeadlineDays: global.defaultDeadlineDays,
        source: 'GLOBAL_DEFAULT',
      };
    }
    return {
      reviewMode: 'APPROVAL_REQUIRED',
      requireReasonOnReject: true,
      defaultDeadlineDays: DEFAULT_DEADLINE_DAYS[resourceType] ?? 5,
      source: 'FALLBACK',
    };
  }

  /**
   * Authoritative separation-of-duties rule:
   * Routine journal-level creation/editing belongs to Chief Editors / authorized Editors.
   * Super Admins operate in supervisory mode unless they supply an explicit audited emergency reason.
   */
  assertRoutineOrEmergency(
    actor: RequestAdminContext,
    emergencyReason?: string | null,
    actionLabel = 'create or modify this journal resource',
  ): { isEmergency: boolean; reason: string | null } {
    const isSuperOnly =
      actor.roles.includes('SUPER_ADMIN') &&
      !actor.roles.some((r) => ['CHIEF_EDITOR', 'EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'].includes(r));

    if (!isSuperOnly) {
      return { isEmergency: false, reason: null };
    }
    const cleaned = (emergencyReason || '').trim();
    if (cleaned.length >= MIN_EMERGENCY_REASON_LENGTH) {
      this.auditEmergency(actor, cleaned, actionLabel);
      return { isEmergency: true, reason: cleaned };
    }
    throw new ForbiddenException(
      `Routine action blocked: Super Admin operates in supervisory mode and cannot routinely ${actionLabel}. Assign a Chief Editor or Editor, or provide an audited emergency intervention reason (min 10 characters).`,
    );
  }

  private auditEmergency(
    actor: RequestAdminContext,
    reason: string,
    actionLabel: string,
    resource?: { type: string; id: string },
  ): void {
    // AuditService.log handles and reports its own persistence failures.
    void this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'supervisory.emergency_intervention',
      resourceType: resource?.type ?? 'supervisory_override',
      resourceId: resource?.id ?? null,
      metadata: { actionLabel, reason },
    });
  }

  async logActivity(params: {
    journalId?: string | null;
    actor?: RequestAdminContext | null;
    resourceType: ReviewResourceType;
    resourceId?: string | null;
    resourceTitle?: string | null;
    reviewRequestId?: string | null;
    action: string;
    summary: string;
    metadata?: Record<string, unknown>;
  }) {
    await this.prisma.resourceActivityEvent
      .create({
        data: {
          journalId: params.journalId ?? null,
          actorId: params.actor?.id ?? null,
          actorEmail: params.actor?.email ?? null,
          actorRole: params.actor?.roles?.[0] ?? null,
          resourceType: params.resourceType,
          resourceId: params.resourceId ?? null,
          resourceTitle: params.resourceTitle ?? null,
          reviewRequestId: params.reviewRequestId ?? null,
          action: params.action,
          summary: params.summary,
          metadata: (params.metadata ?? {}) as Prisma.InputJsonValue,
        },
      })
      .catch(() => undefined);
  }

  async fetchResourceSnapshot(
    resourceType: ReviewResourceType,
    resourceId: string,
    fallbackJournalId?: string,
  ): Promise<{ journalId: string; title: string; snapshot: Record<string, unknown> }> {
    switch (resourceType) {
      case 'VOLUME': {
        const v = await this.prisma.volume.findUnique({
          where: { id: resourceId },
          include: { _count: { select: { issues: true, articles: true } } },
        });
        if (!v || !v.journalId) throw new NotFoundException('Volume not found or not linked to a journal.');
        return {
          journalId: v.journalId,
          title: v.title ? `Volume ${v.volumeNumber}: ${v.title}` : `Volume ${v.volumeNumber} (${v.publicationYear})`,
          snapshot: {
            volumeNumber: v.volumeNumber,
            publicationYear: v.publicationYear,
            title: v.title,
            description: v.description,
            status: v.status,
            startDate: v.startDate?.toISOString() ?? null,
            endDate: v.endDate?.toISOString() ?? null,
            coverImageId: v.coverImageId,
            issueCount: v._count.issues,
            articleCount: v._count.articles,
          },
        };
      }
      case 'ISSUE': {
        const i = await this.prisma.issue.findUnique({
          where: { id: resourceId },
          include: {
            volume: { select: { volumeNumber: true, publicationYear: true } },
            _count: { select: { issueArticles: true } },
            issueArticles: {
              orderBy: { displayOrder: 'asc' },
              select: {
                article: {
                  select: {
                    id: true,
                    title: true,
                    abstract: true,
                    keywords: true,
                    doi: true,
                    articleAuthors: {
                      orderBy: { authorOrder: 'asc' },
                      select: { author: { select: { fullName: true } } },
                    },
                    articleFiles: {
                      where: { isCurrent: true },
                      orderBy: [{ role: 'asc' }, { version: 'asc' }],
                      select: { mediaFileId: true },
                    },
                  },
                },
              },
            },
          },
        });
        if (!i || !i.journalId) throw new NotFoundException('Issue not found or not linked to a journal.');
        return {
          journalId: i.journalId,
          title: `Vol. ${i.volume.volumeNumber}, No. ${i.issueNumber}: ${i.title}`,
          snapshot: {
            issueNumber: i.issueNumber,
            volumeNumber: i.volume.volumeNumber,
            title: i.title,
            slug: i.slug,
            publicationYear: i.publicationYear,
            publicationDate: i.publicationDate?.toISOString() ?? null,
            description: i.description,
            editorialNote: i.editorialNote,
            isSpecialIssue: i.isSpecialIssue,
            issueDoi: i.issueDoi,
            status: i.status,
            coverImageId: i.coverImageId,
            articleCount: i._count.issueArticles,
            // The fingerprint ties the approval to each article's reviewed content.
            articles: i.issueArticles.map(
              ({ article }) => `${article.title} [${sha256Hex(JSON.stringify(article)).slice(0, 12)}]`,
            ),
          },
        };
      }
      case 'ARTICLE': {
        const a = await this.prisma.article.findUnique({
          where: { id: resourceId },
          include: {
            volume: { select: { volumeNumber: true } },
            primaryIssue: { select: { issueNumber: true, title: true } },
            articleAuthors: {
              orderBy: { authorOrder: 'asc' },
              include: { author: { select: { fullName: true, affiliation: true, country: true } } },
            },
            articleFiles: {
              where: { isCurrent: true },
              orderBy: [{ role: 'asc' }, { version: 'asc' }],
              select: { role: true, label: true, version: true, mediaFileId: true },
            },
            references: { orderBy: { order: 'asc' }, select: { citationText: true } },
          },
        });
        if (!a || !a.journalId) throw new NotFoundException('Article not found or not linked to a journal.');
        return {
          journalId: a.journalId,
          title: a.title,
          snapshot: {
            title: a.title,
            subtitle: a.subtitle,
            articleType: a.articleType,
            abstract: a.abstract,
            keywords: a.keywords,
            doi: a.doi,
            pageRange: a.pageRange,
            publicationYear: a.publicationYear,
            publicationDate: a.publicationDate?.toISOString() ?? null,
            status: a.status,
            editorialStatus: a.editorialStatus,
            volumeNumber: a.volume?.volumeNumber ?? null,
            issueNumber: a.primaryIssue?.issueNumber ?? null,
            authors: a.articleAuthors.map((aa) => `${aa.author.fullName}${aa.author.affiliation ? ` (${aa.author.affiliation})` : ''}`),
            files: a.articleFiles.map((f) => `${f.role} v${f.version}`),
            fileIds: a.articleFiles.map((f) => `${f.role}:${f.mediaFileId}`),
            authorAffiliations: a.articleAuthors.map((aa) => aa.affiliationSnap),
            references: a.references.map((r) => r.citationText),
            slug: a.slug,
            subjectCategory: a.subjectCategory,
            license: a.license,
            copyrightStatement: a.copyrightStatement,
            fundingStatement: a.fundingStatement,
            conflictOfInterest: a.conflictOfInterest,
            acknowledgements: a.acknowledgements,
            authorContributions: a.authorContributions,
            dataAvailability: a.dataAvailability,
            ethicsStatement: a.ethicsStatement,
            aiDisclosure: a.aiDisclosure,
          },
        };
      }
      case 'SPECIAL_ISSUE': {
        const s = await this.prisma.specialIssue.findUnique({ where: { id: resourceId } });
        if (!s) throw new NotFoundException('Special issue not found.');
        return {
          journalId: s.journalId,
          title: s.title,
          snapshot: {
            title: s.title,
            slug: s.slug,
            guestEditors: s.guestEditors,
            description: s.description,
            aimsAndScope: s.aimsAndScope,
            keywords: s.keywords,
            submissionDeadline: s.submissionDeadline?.toISOString() ?? null,
            submissionInstructions: s.submissionInstructions,
            submissionUrl: s.submissionUrl,
            bannerFileId: s.bannerFileId,
            status: s.status,
          },
        };
      }
      case 'CALL_FOR_PAPERS': {
        const c = await this.prisma.callForPapers.findUnique({ where: { id: resourceId } });
        if (!c || !c.journalId) throw new NotFoundException('Call for papers not found or not linked to a journal.');
        return {
          journalId: c.journalId,
          title: c.title,
          snapshot: {
            title: c.title,
            slug: c.slug,
            description: c.description,
            researchTopics: c.researchTopics,
            guestEditors: c.guestEditors,
            submissionDeadline: c.submissionDeadline?.toISOString() ?? null,
            submissionUrl: c.submissionUrl,
            status: c.status,
          },
        };
      }
      case 'JOURNAL_PAGE':
      case 'JOURNAL_POLICY': {
        const p = await this.prisma.journalPage.findUnique({ where: { id: resourceId } });
        const resolvedJournalId = p?.journalId ?? fallbackJournalId;
        if (!p || !resolvedJournalId) throw new NotFoundException('Journal page/policy not found.');
        return {
          journalId: resolvedJournalId,
          title: p.title,
          snapshot: {
            title: p.title,
            slug: p.slug,
            category: p.category,
            summary: p.summary,
            isPublished: p.isPublished,
            isTemplate: !p.journalId,
            contentLength: p.contentHtml.length,
            contentPreview: p.contentHtml.slice(0, 600),
            contentHash: sha256Hex(p.contentHtml),
          },
        };
      }
      case 'JOURNAL_ANNOUNCEMENT': {
        const n = await this.prisma.announcement.findUnique({ where: { id: resourceId } });
        if (!n || !n.journalId) throw new NotFoundException('Journal announcement not found.');
        return {
          journalId: n.journalId,
          title: n.title,
          snapshot: {
            title: n.title,
            type: n.type,
            description: n.description,
            isPublished: n.isPublished,
            startsAt: n.startsAt?.toISOString() ?? null,
            expiresAt: n.expiresAt?.toISOString() ?? null,
          },
        };
      }
      case 'JOURNAL_PROFILE':
      case 'JOURNAL_NAVIGATION':
      case 'EDITORIAL_BOARD': {
        const j = await this.prisma.journal.findUnique({
          where: { id: resourceId },
          select: {
            id: true,
            name: true,
            acronym: true,
            shortDescription: true,
            aims: true,
            scope: true,
            editorialEmail: true,
            submissionInstructions: true,
            status: true,
          },
        });
        if (!j) throw new NotFoundException('Journal not found.');
        return {
          journalId: j.id,
          title: `${j.acronym} — ${resourceType.replace(/_/g, ' ')}`,
          snapshot: {
            name: j.name,
            acronym: j.acronym,
            shortDescription: j.shortDescription,
            aims: j.aims,
            scope: j.scope,
            editorialEmail: j.editorialEmail,
            submissionInstructions: j.submissionInstructions,
            status: j.status,
          },
        };
      }
    }
  }

  private async notifySuperAdmins(params: {
    journalId: string;
    journalName: string;
    title: string;
    referenceCode: string;
    resourceTitle: string;
    reviewId: string;
    linkOverride?: string;
    actionLabel: string;
    summary?: string | null;
    sendEmail?: boolean;
  }) {
    const admins = await this.prisma.adminUser.findMany({
      where: {
        isActive: true,
        userRoles: { some: { role: { name: 'SUPER_ADMIN' } } },
      },
      select: { id: true, email: true, fullName: true },
    });
    const link =
      params.linkOverride ??
      (params.reviewId ? `/platform-admin/reviews/${params.reviewId}` : '/platform-admin/messages');
    for (const sa of admins) {
      await this.prisma.inAppNotification
        .create({
          data: {
            userId: sa.id,
            journalId: params.journalId,
            title: params.title,
            message: `${params.journalName}: ${params.resourceTitle} (${params.referenceCode})`,
            linkUrl: link,
          },
        })
        .catch(() => undefined);

      if (params.sendEmail && this.mailer.isConfigured()) {
        void this.mailer
          .sendSupervisoryUpdate(sa.email, {
            recipientName: sa.fullName,
            journalName: params.journalName,
            resourceTitle: params.resourceTitle,
            referenceCode: params.referenceCode,
            actionLabel: params.actionLabel,
            summary: params.summary ?? null,
            portalUrl: this.adminUrl(link),
            journalId: params.journalId,
          })
          .catch(() => undefined);
      }
    }
  }

  private async notifyJournalEditors(params: {
    journalId: string;
    journalName: string;
    submittedById?: string | null;
    title: string;
    referenceCode: string;
    resourceTitle: string;
    reviewId: string;
    actionLabel: string;
    summary?: string | null;
    deadline?: Date | null;
    sendEmail?: boolean;
  }) {
    const assignments = await this.prisma.userJournalAssignment.findMany({
      where: {
        journalId: params.journalId,
        isActive: true,
        status: 'ACTIVE',
        role: { name: { in: ['CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR'] } },
      },
      include: { user: { select: { id: true, email: true, fullName: true } } },
    });
    const recipients = new Map<string, { id: string; email: string; fullName: string }>();
    for (const a of assignments) recipients.set(a.user.id, a.user);
    if (params.submittedById && !recipients.has(params.submittedById)) {
      const sub = await this.prisma.adminUser.findUnique({
        where: { id: params.submittedById },
        select: { id: true, email: true, fullName: true },
      });
      if (sub) recipients.set(sub.id, sub);
    }

    const link = params.reviewId
      ? `/editorial/reviews/${params.reviewId}`
      : '/editorial?tab=feedback';
    for (const r of recipients.values()) {
      await this.prisma.inAppNotification
        .create({
          data: {
            userId: r.id,
            journalId: params.journalId,
            title: params.title,
            message: `${params.journalName}: ${params.resourceTitle} (${params.referenceCode})`,
            linkUrl: link,
          },
        })
        .catch(() => undefined);
      if (params.sendEmail && this.mailer.isConfigured()) {
        void this.mailer
          .sendSupervisoryUpdate(r.email, {
            recipientName: r.fullName,
            journalName: params.journalName,
            resourceTitle: params.resourceTitle,
            referenceCode: params.referenceCode,
            actionLabel: params.actionLabel,
            summary: params.summary ?? null,
            deadlineDate: params.deadline ? params.deadline.toISOString().slice(0, 10) : null,
            portalUrl: this.adminUrl(link),
            journalId: params.journalId,
          })
          .catch(() => undefined);
      }
    }
  }

  /**
   * Submit or resubmit a journal resource into the universal supervisory review queue.
   * Creates an immutable version snapshot and computes field diff vs previous version.
   */
  async submitForReview(params: {
    actor: RequestAdminContext;
    resourceType: ReviewResourceType;
    resourceId: string;
    changeSummary?: string | null;
    priority?: ReviewPriority;
    forceOpenReview?: boolean;
    notifyByEmail?: boolean;
    fallbackJournalId?: string;
  }) {
    const { journalId, title, snapshot } = await this.fetchResourceSnapshot(
      params.resourceType,
      params.resourceId,
      params.fallbackJournalId,
    );
    const journal = await this.prisma.journal.findUnique({
      where: { id: journalId },
      select: { id: true, name: true, acronym: true },
    });
    if (!journal) throw new NotFoundException('Journal not found.');

    const policy = await this.getEffectivePolicy(journalId, params.resourceType);

    // For NOTIFICATION_ONLY when not explicitly forced, just record activity
    if (policy.reviewMode === 'NOTIFICATION_ONLY' && !params.forceOpenReview) {
      await this.logActivity({
        journalId,
        actor: params.actor,
        resourceType: params.resourceType,
        resourceId: params.resourceId,
        resourceTitle: title,
        action: 'resource.updated_notified',
        summary: params.changeSummary || `${title} updated (${params.resourceType})`,
        metadata: { reviewMode: policy.reviewMode },
      });
      return { mode: 'NOTIFICATION_ONLY', reviewRequest: null };
    }

    const existingOpen = await this.prisma.reviewRequest.findFirst({
      where: {
        journalId,
        resourceType: params.resourceType,
        resourceId: params.resourceId,
        status: { in: OPEN_REVIEW_STATUSES },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
      },
    });

    const latestPriorApproved = await this.prisma.reviewRequestVersion.findFirst({
      where: {
        reviewRequest: {
          journalId,
          resourceType: params.resourceType,
          resourceId: params.resourceId,
        },
        isApprovedSnapshot: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const deadline = new Date(Date.now() + policy.defaultDeadlineDays * 86_400_000);

    let saved;
    let isResubmission = false;
    if (existingOpen) {
      isResubmission = existingOpen.status === 'CHANGES_REQUESTED';
      const prevSnap =
        (existingOpen.versions[0]?.snapshotJson as Record<string, unknown> | undefined) ??
        (latestPriorApproved?.snapshotJson as Record<string, unknown> | undefined) ??
        null;
      const nextVersion = existingOpen.currentVersion + 1;
      const changedFields = computeChangedFields(prevSnap, snapshot);
      const nextStatus: ReviewRequestStatus = isResubmission ? 'RESUBMITTED' : 'PENDING_REVIEW';

      saved = await this.prisma.$transaction(async (tx) => {
        await tx.reviewRequestVersion.create({
          data: {
            reviewRequestId: existingOpen.id,
            versionNumber: nextVersion,
            snapshotJson: snapshot as Prisma.InputJsonValue,
            previousSnapshotJson: prevSnap ? (prevSnap as Prisma.InputJsonValue) : undefined,
            changedFields,
            changeSummary: params.changeSummary ?? (isResubmission ? 'Revised and resubmitted after feedback' : 'Updated submission'),
            submittedById: params.actor.id,
          },
        });
        return tx.reviewRequest.update({
          where: { id: existingOpen.id },
          data: {
            resourceTitle: title,
            currentVersion: nextVersion,
            status: nextStatus,
            priority: params.priority ?? existingOpen.priority,
            submittedById: params.actor.id,
            submittedAt: new Date(),
            deadline,
            reviewMode: policy.reviewMode,
          },
        });
      });
    } else {
      const prevSnap = (latestPriorApproved?.snapshotJson as Record<string, unknown> | undefined) ?? null;
      const changedFields = computeChangedFields(prevSnap, snapshot);
      const refCode = makeReferenceCode(params.resourceType);

      saved = await this.prisma.$transaction(async (tx) => {
        await tx.reviewRequest.updateMany({
          where: {
            journalId,
            resourceType: params.resourceType,
            resourceId: params.resourceId,
            status: 'APPROVED',
          },
          data: { status: 'SUPERSEDED' },
        });
        const req = await tx.reviewRequest.create({
          data: {
            referenceCode: refCode,
            journalId,
            resourceType: params.resourceType,
            resourceId: params.resourceId,
            resourceTitle: title,
            currentVersion: 1,
            submittedById: params.actor.id,
            reviewMode: policy.reviewMode,
            status: 'PENDING_REVIEW',
            priority: params.priority ?? 'NORMAL',
            deadline,
          },
        });
        await tx.reviewRequestVersion.create({
          data: {
            reviewRequestId: req.id,
            versionNumber: 1,
            snapshotJson: snapshot as Prisma.InputJsonValue,
            previousSnapshotJson: prevSnap ? (prevSnap as Prisma.InputJsonValue) : undefined,
            changedFields,
            changeSummary: params.changeSummary ?? 'Initial submission for publisher review',
            submittedById: params.actor.id,
          },
        });
        return req;
      });
    }

    await this.logActivity({
      journalId,
      actor: params.actor,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      resourceTitle: title,
      reviewRequestId: saved.id,
      action: isResubmission ? 'review.resubmitted' : 'review.submitted',
      summary: isResubmission
        ? `Resubmitted ${title} (${saved.referenceCode}, v${saved.currentVersion})`
        : `Submitted ${title} for publisher review (${saved.referenceCode})`,
    });

    await this.notifySuperAdmins({
      journalId,
      journalName: journal.acronym,
      title: isResubmission ? `Resubmitted for Review (${saved.referenceCode})` : `New Review Request (${saved.referenceCode})`,
      referenceCode: saved.referenceCode,
      resourceTitle: title,
      reviewId: saved.id,
      linkOverride: ['VOLUME', 'ISSUE', 'ARTICLE'].includes(params.resourceType)
        ? '/platform-admin/publications'
        : undefined,
      actionLabel: isResubmission ? 'Resubmitted After Corrections' : 'Submitted for Publisher Review',
      summary: params.changeSummary ?? null,
      sendEmail: params.notifyByEmail ?? true,
    });

    return { mode: policy.reviewMode, reviewRequest: saved };
  }

  /**
   * Returns latest supervisory review status for a batch of resource IDs.
   */
  async getLatestReviewMap(resourceType: ReviewResourceType, resourceIds: string[]) {
    const map = new Map<string, { id: string; referenceCode: string; status: ReviewRequestStatus; currentVersion: number; priority: ReviewPriority; deadline: string | null }>();
    if (resourceIds.length === 0) return map;
    const rows = await this.prisma.reviewRequest.findMany({
      where: { resourceType, resourceId: { in: resourceIds } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        referenceCode: true,
        resourceId: true,
        status: true,
        currentVersion: true,
        priority: true,
        deadline: true,
      },
    });
    for (const r of rows) {
      if (!map.has(r.resourceId)) {
        map.set(r.resourceId, {
          id: r.id,
          referenceCode: r.referenceCode,
          status: r.status,
          currentVersion: r.currentVersion,
          priority: r.priority,
          deadline: r.deadline?.toISOString() ?? null,
        });
      }
    }
    return map;
  }

  /**
   * True when the resource's most recent review is approved and still matches the live record.
   * An approval whose content has since been edited is marked SUPERSEDED so it can be resubmitted.
   */
  async hasCurrentApproval(
    journalId: string,
    resourceType: ReviewResourceType,
    resourceId: string,
  ): Promise<{ approved: boolean; changedFields: string[]; latestStatus: ReviewRequestStatus | null }> {
    const latest = await this.prisma.reviewRequest.findFirst({
      where: { journalId, resourceType, resourceId, status: { notIn: INACTIVE_REVIEW_STATUSES } },
      orderBy: { createdAt: 'desc' },
      include: {
        versions: { where: { isApprovedSnapshot: true }, orderBy: { versionNumber: 'desc' }, take: 1 },
      },
    });
    const latestStatus = latest?.status ?? null;
    if (latest?.status !== 'APPROVED') return { approved: false, changedFields: [], latestStatus };

    const approvedSnapshot = latest.versions[0]?.snapshotJson as Record<string, unknown> | undefined;
    if (!approvedSnapshot) return { approved: false, changedFields: [], latestStatus };

    const live = await this.fetchResourceSnapshot(resourceType, resourceId);
    const changedFields = substantiveChanges(resourceType, approvedSnapshot, live.snapshot);
    if (changedFields.length === 0) return { approved: true, changedFields, latestStatus };

    await this.prisma.reviewRequest.updateMany({
      where: { id: latest.id, status: 'APPROVED' },
      data: { status: 'SUPERSEDED' },
    });
    return { approved: false, changedFields, latestStatus: 'SUPERSEDED' };
  }

  /**
   * Call after editing or publishing a journal resource. Invalidates an approval the change made stale.
   * When the resource is live without a current approval, it is queued for Super Admin review
   * (or only logged, when the journal's policy is NOTIFICATION_ONLY).
   */
  async reviewLiveChange(
    actor: RequestAdminContext,
    resource: { journalId: string | null; type: ReviewResourceType; id: string; isLive: boolean },
    changeSummary: string,
  ): Promise<void> {
    const { journalId, type, id, isLive } = resource;
    if (!journalId) return;
    const { approved, changedFields, latestStatus } = await this.hasCurrentApproval(journalId, type, id);
    // While corrections are outstanding, the editor resubmits explicitly once they are finished.
    if (!isLive || approved || latestStatus === 'CHANGES_REQUESTED') return;
    await this.submitForReview({
      actor,
      resourceType: type,
      resourceId: id,
      changeSummary:
        changedFields.length > 0 ? `${changeSummary} Changed: ${changedFields.join(', ')}.` : changeSummary,
      priority: 'HIGH',
      notifyByEmail: false,
    });
  }

  /** RESTRICTED resources may only be changed or published by publisher-level administrators. */
  async assertNotRestricted(
    actor: RequestAdminContext,
    journalId: string | null | undefined,
    resourceType: ReviewResourceType,
  ): Promise<void> {
    if (!journalId || isGlobalPublisherManager(actor)) return;
    const { reviewMode } = await this.getEffectivePolicy(journalId, resourceType);
    if (reviewMode === 'RESTRICTED') {
      throw new ForbiddenException(
        `Publisher policy restricts ${resourceType.toLowerCase().replace(/_/g, ' ')} changes on this journal to publisher administrators.`,
      );
    }
  }

  /** New records have never been reviewed, so they may only start out public if policy needs no approval. */
  async assertMayCreatePublished(
    journalId: string | null,
    resourceType: ReviewResourceType,
  ): Promise<void> {
    if (!journalId) return;
    const { reviewMode } = await this.getEffectivePolicy(journalId, resourceType);
    if (reviewMode === 'APPROVAL_REQUIRED' || reviewMode === 'RESTRICTED') {
      throw new ConflictException('Save this as a draft and send it for Super Admin approval before publishing it.');
    }
  }

  /**
   * Publication gate driven by the journal's effective supervisory policy.
   * NOTIFICATION_ONLY and REVIEW_AFTER_PUBLICATION allow publishing straight away; APPROVAL_REQUIRED and
   * RESTRICTED need a Super Admin approval of this exact resource that still matches its live content.
   */
  async assertApprovedForPublish(
    actor: RequestAdminContext,
    journalId: string | null | undefined,
    resourceType: ReviewResourceType,
    resourceId: string,
    emergencyReason?: string | null,
  ): Promise<void> {
    if (!journalId) {
      throw new ConflictException('Assign this record to a journal before publishing it.');
    }
    await this.assertNotRestricted(actor, journalId, resourceType);
    const { reviewMode } = await this.getEffectivePolicy(journalId, resourceType);
    if (reviewMode === 'NOTIFICATION_ONLY' || reviewMode === 'REVIEW_AFTER_PUBLICATION') return;

    const { approved, changedFields } = await this.hasCurrentApproval(journalId, resourceType, resourceId);
    if (approved) return;

    const label = resourceType.toLowerCase().replace(/_/g, ' ');
    const reason = (emergencyReason || '').trim();
    if (actor.roles.includes('SUPER_ADMIN') && reason.length >= MIN_EMERGENCY_REASON_LENGTH) {
      this.auditEmergency(actor, reason, `publish ${label} without approval`, {
        type: resourceType.toLowerCase(),
        id: resourceId,
      });
      return;
    }

    throw new ConflictException(
      changedFields.length > 0
        ? `This ${label} changed after it was approved (${changedFields.join(', ')}). Send it for Super Admin approval again.`
        : `Approval required before publishing this ${label}. Please send it for Super Admin approval first.`,
    );
  }

  /**
   * Readies a volume, issue or article for a decision made while looking at its live content.
   * The review always carries a snapshot of exactly that content, so an approval cannot cover anything else.
   */
  async preparePublicationReview(
    actor: RequestAdminContext,
    resourceType: 'VOLUME' | 'ISSUE' | 'ARTICLE',
    resourceId: string,
  ): Promise<string> {
    const { journalId, title, snapshot } = await this.fetchResourceSnapshot(resourceType, resourceId);
    const existing = await this.prisma.reviewRequest.findFirst({
      where: { journalId, resourceType, resourceId, status: { notIn: ['REJECTED', ...INACTIVE_REVIEW_STATUSES] } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, currentVersion: true },
    });
    const changeSummary = 'Live content reviewed on the publication review screen.';

    return this.prisma.$transaction(async (tx) => {
      if (!existing) {
        const created = await tx.reviewRequest.create({
          data: {
            referenceCode: makeReferenceCode(resourceType),
            journalId,
            resourceType,
            resourceId,
            resourceTitle: title,
            submittedById: actor.id,
            assignedSupervisorId: actor.id,
            versions: {
              create: {
                versionNumber: 1,
                snapshotJson: snapshot as Prisma.InputJsonValue,
                changedFields: [],
                changeSummary,
                submittedById: actor.id,
              },
            },
          },
        });
        return created.id;
      }

      const versionNumber = existing.currentVersion + 1;
      const claimed = await tx.reviewRequest.updateMany({
        where: { id: existing.id, currentVersion: existing.currentVersion },
        data: { status: 'PENDING_REVIEW', currentVersion: versionNumber, resourceTitle: title },
      });
      if (claimed.count !== 1) throw new ConflictException(CONCURRENT_UPDATE_MESSAGE);
      await tx.reviewRequestVersion.create({
        data: {
          reviewRequestId: existing.id,
          versionNumber,
          snapshotJson: snapshot as Prisma.InputJsonValue,
          changedFields: [],
          changeSummary,
          submittedById: actor.id,
        },
      });
      return existing.id;
    });
  }

  /**
   * Super Admin sends a change request for anything in a specific journal to its Chief Editor.
   */
  async createChangeRequest(
    actor: RequestAdminContext,
    input: {
      journalId: string;
      resourceType?: ReviewResourceType;
      resourceId?: string | null;
      title?: string | null;
      summary: string;
      fieldPath?: string | null;
      priority?: ReviewPriority;
      deadline?: string | null;
    },
    ipAddress?: string | null,
  ) {
    if (!actor.roles.includes('SUPER_ADMIN')) {
      throw new ForbiddenException('Only Super Administrators can send change requests to Chief Editors.');
    }
    const summary = input.summary.trim();
    if (!summary) {
      throw new BadRequestException('Please describe the changes requested from the Chief Editor.');
    }
    const journal = await this.prisma.journal.findUnique({
      where: { id: input.journalId },
      select: { id: true, name: true, acronym: true },
    });
    if (!journal) throw new NotFoundException('Journal not found.');

    const resourceType: ReviewResourceType = input.resourceType ?? 'JOURNAL_PROFILE';
    const resourceId = (input.resourceId || '').trim() || journal.id;

    let title = (input.title || '').trim();
    let snapshot: Record<string, unknown> = {
      journal: `${journal.acronym} — ${journal.name}`,
      area: resourceType.replace(/_/g, ' '),
      requestedChanges: summary,
      ...(input.fieldPath?.trim() ? { fieldPath: input.fieldPath.trim() } : {}),
    };

    if (resourceId !== journal.id) {
      const fetched = await this.fetchResourceSnapshot(resourceType, resourceId, journal.id);
      if (fetched.journalId !== journal.id) {
        throw new BadRequestException('The selected resource belongs to a different journal.');
      }
      if (!title) title = fetched.title;
      snapshot = fetched.snapshot;
    } else if (!title) {
      title = `${journal.acronym} — ${resourceType === 'JOURNAL_PROFILE' ? 'General Quality / Journal Change' : resourceType.replace(/_/g, ' ')}`;
    }

    const policy = await this.getEffectivePolicy(journal.id, resourceType);
    const nextDeadline = input.deadline
      ? new Date(input.deadline)
      : new Date(Date.now() + policy.defaultDeadlineDays * 86_400_000);
    const priority: ReviewPriority = input.priority ?? 'NORMAL';

    // Reuse existing open request only when targeting a specific non-journal resource without a custom title
    const existingOpen =
      resourceId !== journal.id && !(input.title || '').trim()
        ? await this.prisma.reviewRequest.findFirst({
            where: {
              journalId: journal.id,
              resourceType,
              resourceId,
              status: { in: OPEN_REVIEW_STATUSES },
            },
            orderBy: { updatedAt: 'desc' },
          })
        : null;

    const saved = await this.prisma.$transaction(async (tx) => {
      let req = existingOpen;
      if (!req) {
        req = await tx.reviewRequest.create({
          data: {
            referenceCode: makeReferenceCode(resourceType),
            journalId: journal.id,
            resourceType,
            resourceId,
            resourceTitle: title,
            currentVersion: 1,
            submittedById: actor.id,
            assignedSupervisorId: actor.id,
            reviewMode: policy.reviewMode,
            status: 'CHANGES_REQUESTED',
            priority,
            currentDecision: 'REQUEST_CHANGES',
            decisionReason: summary,
            deadline: nextDeadline,
            decidedAt: new Date(),
          },
        });
        await tx.reviewRequestVersion.create({
          data: {
            reviewRequestId: req.id,
            versionNumber: 1,
            snapshotJson: snapshot as Prisma.InputJsonValue,
            changedFields: [],
            changeSummary: `Change request initiated by Super Admin: ${summary.slice(0, 200)}`,
            submittedById: actor.id,
          },
        });
      } else {
        req = await tx.reviewRequest.update({
          where: { id: req.id },
          data: {
            status: 'CHANGES_REQUESTED',
            priority,
            deadline: nextDeadline,
            assignedSupervisorId: actor.id,
            currentDecision: 'REQUEST_CHANGES',
            decisionReason: summary,
            decidedAt: new Date(),
          },
        });
      }

      await tx.reviewDecision.create({
        data: {
          reviewRequestId: req.id,
          versionNumber: req.currentVersion,
          decidedById: actor.id,
          decision: 'REQUEST_CHANGES',
          summary,
          deadline: nextDeadline,
          resubmissionRequired: true,
        },
      });

      await tx.reviewComment.create({
        data: {
          reviewRequestId: req.id,
          journalId: journal.id,
          authorId: actor.id,
          authorRole: 'SUPER_ADMIN',
          visibility: 'EDITOR_VISIBLE',
          fieldPath: input.fieldPath?.trim() || null,
          body: summary,
        },
      });

      return req;
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'supervisory.change_request.created',
      resourceType: 'review_request',
      resourceId: saved.id,
      ipAddress: ipAddress ?? null,
      metadata: {
        referenceCode: saved.referenceCode,
        journalAcronym: journal.acronym,
        targetType: resourceType,
        targetId: resourceId,
      },
    });

    await this.logActivity({
      journalId: journal.id,
      actor,
      resourceType,
      resourceId,
      resourceTitle: saved.resourceTitle,
      reviewRequestId: saved.id,
      action: 'review.changes_requested',
      summary: `Change requested on ${saved.resourceTitle} (${saved.referenceCode}): ${summary}`,
    });

    await this.notifyJournalEditors({
      journalId: journal.id,
      journalName: journal.acronym,
      title: `Change Request from Super Admin (${saved.referenceCode})`,
      referenceCode: saved.referenceCode,
      resourceTitle: saved.resourceTitle,
      reviewId: saved.id,
      actionLabel: 'Changes Requested by Super Admin',
      summary,
      deadline: nextDeadline,
      sendEmail: true,
    });

    return saved;
  }

  /**
   * Chief Editor submits completed changes in response to a Super Admin change request.
   * Visible immediately to Super Admin in Change Requests, Dashboard, and Journal Monitoring.
   */
  async submitChanges(
    reviewId: string,
    actor: RequestAdminContext,
    input: {
      changeSummary: string;
      fieldPath?: string | null;
      referenceUrl?: string | null;
    },
    ipAddress?: string | null,
  ) {
    const req = await this.prisma.reviewRequest.findUnique({
      where: { id: reviewId },
      include: {
        journal: { select: { id: true, name: true, acronym: true } },
        versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
      },
    });
    if (!req) throw new NotFoundException('Change request not found.');
    assertJournalScope(actor, req.journalId, JOURNAL_SCOPES.SUPERVISORY_SUBMIT);
    if (req.status !== 'CHANGES_REQUESTED') {
      throw new ConflictException('Changes can only be submitted while the publisher is waiting for them.');
    }

    const summary = input.changeSummary.trim();
    if (summary.length < 3) {
      throw new BadRequestException('Please describe the changes you made before submitting.');
    }

    const prevSnap = (req.versions[0]?.snapshotJson as Record<string, unknown> | undefined) ?? null;
    let currentSnap: Record<string, unknown> = {
      ...(prevSnap ?? {}),
      editorSubmittedChanges: summary,
      ...(input.referenceUrl?.trim() ? { referenceUrl: input.referenceUrl.trim() } : {}),
      submittedBy: actor.fullName,
      submittedAt: new Date().toISOString(),
    };

    if (req.resourceId !== req.journalId) {
      const live = await this.fetchResourceSnapshot(req.resourceType, req.resourceId, req.journalId).catch(() => null);
      if (live?.snapshot) {
        currentSnap = {
          ...live.snapshot,
          editorSubmittedChanges: summary,
          ...(input.referenceUrl?.trim() ? { referenceUrl: input.referenceUrl.trim() } : {}),
        };
      }
    }

    const nextVersion = req.currentVersion + 1;
    const changedFields = computeChangedFields(prevSnap, currentSnap);
    const commentBody = input.referenceUrl?.trim()
      ? `Submitted Changes:\n${summary}\n\nReference: ${input.referenceUrl.trim()}`
      : `Submitted Changes:\n${summary}`;

    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.reviewRequest.updateMany({
        where: { id: req.id, status: 'CHANGES_REQUESTED', currentVersion: req.currentVersion },
        data: {
          status: 'RESUBMITTED',
          currentVersion: nextVersion,
          submittedById: actor.id,
          submittedAt: new Date(),
          currentDecision: null,
        },
      });
      if (claimed.count !== 1) throw new ConflictException(CONCURRENT_UPDATE_MESSAGE);

      await tx.reviewRequestVersion.create({
        data: {
          reviewRequestId: req.id,
          versionNumber: nextVersion,
          snapshotJson: currentSnap as Prisma.InputJsonValue,
          previousSnapshotJson: prevSnap ? (prevSnap as Prisma.InputJsonValue) : undefined,
          changedFields,
          changeSummary: summary,
          submittedById: actor.id,
        },
      });

      await tx.reviewComment.create({
        data: {
          reviewRequestId: req.id,
          journalId: req.journalId,
          authorId: actor.id,
          authorRole: actor.roles[0] ?? 'CHIEF_EDITOR',
          visibility: 'EDITOR_VISIBLE',
          fieldPath: input.fieldPath?.trim() || null,
          body: commentBody,
        },
      });

      return tx.reviewRequest.findUniqueOrThrow({ where: { id: req.id } });
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'supervisory.changes_submitted',
      resourceType: 'review_request',
      resourceId: req.id,
      ipAddress: ipAddress ?? null,
      metadata: {
        referenceCode: req.referenceCode,
        journalAcronym: req.journal.acronym,
        version: nextVersion,
      },
    });

    await this.logActivity({
      journalId: req.journalId,
      actor,
      resourceType: req.resourceType,
      resourceId: req.resourceId,
      resourceTitle: req.resourceTitle,
      reviewRequestId: req.id,
      action: 'review.changes_submitted',
      summary: `Chief Editor submitted changes for ${req.resourceTitle} (${req.referenceCode}, v${nextVersion}): ${summary}`,
    });

    await this.notifySuperAdmins({
      journalId: req.journalId,
      journalName: req.journal.acronym,
      title: `Changes Submitted (${req.referenceCode})`,
      referenceCode: req.referenceCode,
      resourceTitle: req.resourceTitle,
      reviewId: req.id,
      actionLabel: 'Changes Submitted by Chief Editor',
      summary,
      sendEmail: true,
    });

    return updated;
  }

  /**
   * Super Admin decision handler for reviewing submitted changes:
   * - APPROVE ("Accept Changes"): only after Chief Editor has submitted changes (RESUBMITTED) or submitted a review item.
   * - REQUEST_CHANGES ("Reject & Ask to Redo" or "Ask for Changes"): sends back to Chief Editor with required instructions.
   */
  async applyDecision(
    reviewId: string,
    actor: RequestAdminContext,
    input: {
      decision: 'APPROVE' | 'REQUEST_CHANGES' | 'REJECT' | 'UNDER_REVIEW' | 'ESCALATE';
      summary?: string | null;
      reason?: string | null;
      priority?: ReviewPriority;
      deadline?: string | null;
      resubmissionRequired?: boolean;
      fieldComments?: Array<{ fieldPath?: string | null; body: string }>;
    },
    ipAddress?: string | null,
  ) {
    if (!actor.roles.includes('SUPER_ADMIN')) {
      throw new ForbiddenException('Only Super Administrators can accept changes or ask to redo them.');
    }

    const req = await this.prisma.reviewRequest.findUnique({
      where: { id: reviewId },
      include: { journal: { select: { id: true, name: true, acronym: true } } },
    });
    if (!req) throw new NotFoundException('Change request not found.');

    // Super Admin can only accept changes after the Chief Editor submits them (not while still waiting for editor)
    if (input.decision === 'APPROVE' && req.status === 'CHANGES_REQUESTED') {
      throw new BadRequestException(
        'Cannot accept before the Chief Editor submits their changes. Wait for their submission first.',
      );
    }

    // Hard REJECT converts cleanly into REQUEST_CHANGES ("Reject & Ask to Redo") so the Chief Editor always redoes it
    const effectiveDecision: EffectiveDecision =
      input.decision === 'REJECT' ? 'REQUEST_CHANGES' : input.decision;

    if (!DECISION_PRECONDITIONS[effectiveDecision].includes(req.status)) {
      throw new ConflictException(
        `This review is ${req.status.toLowerCase().replace(/_/g, ' ')}, so that decision no longer applies.`,
      );
    }

    if (
      effectiveDecision === 'REQUEST_CHANGES' &&
      !(input.summary || '').trim() &&
      !(input.reason || '').trim() &&
      (!input.fieldComments || input.fieldComments.length === 0)
    ) {
      throw new BadRequestException('Please tell the Chief Editor what needs to be changed or redone.');
    }

    const statusMap: Record<EffectiveDecision, ReviewRequestStatus> = {
      APPROVE: 'APPROVED',
      REQUEST_CHANGES: 'CHANGES_REQUESTED',
      UNDER_REVIEW: 'UNDER_REVIEW',
      ESCALATE: req.status,
    };
    const nextStatus = statusMap[effectiveDecision];
    const nextDeadline = input.deadline ? new Date(input.deadline) : req.deadline;
    const nextPriority: ReviewPriority =
      effectiveDecision === 'ESCALATE' ? 'CRITICAL' : input.priority ?? req.priority;
    const decisionNote = (input.reason || input.summary || '').trim() || null;

    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.reviewRequest.updateMany({
        where: { id: req.id, status: req.status, currentVersion: req.currentVersion },
        data: {
          status: nextStatus,
          priority: nextPriority,
          deadline: nextDeadline,
          assignedSupervisorId: actor.id,
          currentDecision: input.decision === 'REJECT' ? 'REJECT' : effectiveDecision,
          decisionReason:
            decisionNote || (effectiveDecision === 'APPROVE' ? 'Changes accepted by Super Admin.' : null),
          decidedAt: ['APPROVE', 'REQUEST_CHANGES'].includes(effectiveDecision) ? new Date() : req.decidedAt,
        },
      });
      if (claimed.count !== 1) throw new ConflictException(CONCURRENT_UPDATE_MESSAGE);

      await tx.reviewDecision.create({
        data: {
          reviewRequestId: req.id,
          versionNumber: req.currentVersion,
          decidedById: actor.id,
          decision: input.decision === 'REJECT' ? 'REJECT' : effectiveDecision,
          summary: input.summary?.trim() || (effectiveDecision === 'APPROVE' ? 'Changes accepted by Super Admin.' : null),
          reason: input.reason?.trim() || null,
          deadline: nextDeadline,
          resubmissionRequired: effectiveDecision === 'REQUEST_CHANGES',
        },
      });

      if (effectiveDecision === 'APPROVE') {
        await tx.reviewRequestVersion.updateMany({
          where: { reviewRequestId: req.id, versionNumber: req.currentVersion },
          data: { isApprovedSnapshot: true },
        });
      }

      if (input.fieldComments && input.fieldComments.length > 0) {
        for (const fc of input.fieldComments) {
          if (!fc.body.trim()) continue;
          await tx.reviewComment.create({
            data: {
              reviewRequestId: req.id,
              journalId: req.journalId,
              authorId: actor.id,
              authorRole: 'SUPER_ADMIN',
              visibility: 'EDITOR_VISIBLE',
              fieldPath: fc.fieldPath?.trim() || null,
              body: fc.body.trim(),
            },
          });
        }
      } else if (effectiveDecision === 'REQUEST_CHANGES' && decisionNote) {
        await tx.reviewComment.create({
          data: {
            reviewRequestId: req.id,
            journalId: req.journalId,
            authorId: actor.id,
            authorRole: 'SUPER_ADMIN',
            visibility: 'EDITOR_VISIBLE',
            body: input.decision === 'REJECT' ? `Rejected — Please redo:\n${decisionNote}` : decisionNote,
          },
        });
      }

      return tx.reviewRequest.findUniqueOrThrow({ where: { id: req.id } });
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: `supervisory.decision.${input.decision.toLowerCase()}`,
      resourceType: 'review_request',
      resourceId: req.id,
      ipAddress: ipAddress ?? null,
      metadata: {
        referenceCode: req.referenceCode,
        journalAcronym: req.journal.acronym,
        resourceType: req.resourceType,
        version: req.currentVersion,
      },
    });

    await this.logActivity({
      journalId: req.journalId,
      actor,
      resourceType: req.resourceType,
      resourceId: req.resourceId,
      resourceTitle: req.resourceTitle,
      reviewRequestId: req.id,
      action: `review.${effectiveDecision.toLowerCase()}`,
      summary:
        effectiveDecision === 'APPROVE'
          ? `Accepted changes on ${req.resourceTitle} (${req.referenceCode})`
          : input.decision === 'REJECT'
            ? `Rejected changes and asked to redo ${req.resourceTitle} (${req.referenceCode})${decisionNote ? `: ${decisionNote}` : ''}`
            : `Asked for changes on ${req.resourceTitle} (${req.referenceCode})${decisionNote ? `: ${decisionNote}` : ''}`,
    });

    const labelMap: Record<EffectiveDecision, string> = {
      APPROVE: 'Changes Accepted by Super Admin',
      REQUEST_CHANGES:
        input.decision === 'REJECT'
          ? 'Changes Rejected — Please Redo'
          : 'Changes Requested by Super Admin',
      UNDER_REVIEW: 'Marked Under Review',
      ESCALATE: 'Escalated to High Priority',
    };

    if (effectiveDecision !== 'UNDER_REVIEW') {
      await this.notifyJournalEditors({
        journalId: req.journalId,
        journalName: req.journal.acronym,
        submittedById: req.submittedById,
        title: `${labelMap[effectiveDecision]} (${req.referenceCode})`,
        referenceCode: req.referenceCode,
        resourceTitle: req.resourceTitle,
        reviewId: req.id,
        actionLabel: labelMap[effectiveDecision],
        summary: decisionNote,
        deadline: nextDeadline,
        sendEmail: true,
      });
    }

    return updated;
  }

  /** Ensures a comment's review request and parent belong to the journal it is posted on. */
  private async assertCommentTargets(
    input: { journalId: string; reviewRequestId?: string | null; parentId?: string | null },
    isSuper: boolean,
  ): Promise<{ visibility: MessageVisibility } | null> {
    if (input.reviewRequestId) {
      const review = await this.prisma.reviewRequest.findFirst({
        where: { id: input.reviewRequestId, journalId: input.journalId },
        select: { id: true },
      });
      if (!review) throw new BadRequestException('That review request does not belong to this journal.');
    }
    if (!input.parentId) return null;

    const parent = await this.prisma.reviewComment.findFirst({
      where: {
        id: input.parentId,
        journalId: input.journalId,
        reviewRequestId: input.reviewRequestId ?? null,
        ...(isSuper ? {} : { visibility: { not: 'INTERNAL_SUPER_ADMIN' as const } }),
      },
      select: { visibility: true },
    });
    if (!parent) throw new BadRequestException('The message you are replying to is not in this conversation.');
    return parent;
  }

  /**
   * Confidentiality boundary: INTERNAL_SUPER_ADMIN comments are NEVER visible to non-Super-Admins.
   */
  async addComment(
    actor: RequestAdminContext,
    input: {
      journalId: string;
      reviewRequestId?: string | null;
      parentId?: string | null;
      visibility?: MessageVisibility;
      fieldPath?: string | null;
      body: string;
    },
  ) {
    const isSuper = actor.roles.includes('SUPER_ADMIN');
    const parent = await this.assertCommentTargets(input, isSuper);
    const requestedVisibility: MessageVisibility = isSuper
      ? input.visibility ?? 'EDITOR_VISIBLE'
      : input.visibility === 'GENERAL_JOURNAL'
        ? 'GENERAL_JOURNAL'
        : 'EDITOR_VISIBLE';
    // A reply can never be more visible than the internal note it answers.
    const finalVisibility: MessageVisibility =
      parent?.visibility === 'INTERNAL_SUPER_ADMIN' ? 'INTERNAL_SUPER_ADMIN' : requestedVisibility;

    const comment = await this.prisma.reviewComment.create({
      data: {
        journalId: input.journalId,
        reviewRequestId: input.reviewRequestId ?? null,
        authorId: actor.id,
        authorRole: isSuper
          ? 'SUPER_ADMIN'
          : getJournalRoles(actor, input.journalId)[0] ?? actor.roles[0] ?? 'USER',
        parentId: input.parentId ?? null,
        visibility: finalVisibility,
        fieldPath: input.fieldPath?.trim() || null,
        body: input.body.trim(),
      },
      include: { author: { select: { id: true, fullName: true, email: true } } },
    });

    // Notify opposite party only when message is NOT an internal Super Admin note
    if (finalVisibility !== 'INTERNAL_SUPER_ADMIN') {
      const journal = await this.prisma.journal.findUnique({
        where: { id: input.journalId },
        select: { acronym: true },
      });
      if (isSuper) {
        await this.notifyJournalEditors({
          journalId: input.journalId,
          journalName: journal?.acronym || 'Journal',
          title: input.reviewRequestId ? 'New Publisher Comment on Review' : 'New Message from Publisher',
          referenceCode: input.reviewRequestId ? 'REVIEW' : 'MSG',
          resourceTitle: input.body.slice(0, 80),
          reviewId: input.reviewRequestId || '',
          actionLabel: 'New Supervisory Message',
          summary: input.body.slice(0, 280),
          sendEmail: false,
        });
      } else {
        await this.notifySuperAdmins({
          journalId: input.journalId,
          journalName: journal?.acronym || 'Journal',
          title: input.reviewRequestId ? 'Chief Editor Reply on Review' : 'New Message from Chief Editor',
          referenceCode: input.reviewRequestId ? 'REVIEW' : 'MSG',
          resourceTitle: input.body.slice(0, 80),
          reviewId: input.reviewRequestId || '',
          actionLabel: 'Editorial Reply',
          summary: input.body.slice(0, 280),
          sendEmail: false,
        });
      }
    }

    return comment;
  }
}
