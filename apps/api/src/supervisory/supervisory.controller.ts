import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type {
  MessageVisibility,
  Prisma,
  ReviewMode,
  ReviewPriority,
  ReviewRequestStatus,
  ReviewResourceType,
} from '@prisma/client';
import type { Request } from 'express';
import { z } from 'zod';
import {
  CurrentAdmin,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { assertJournalAccess, SuperAdminGuard } from '../auth/guards';
import { SupervisoryService } from './supervisory.service';

const NON_PUBLICATION_FILTER = { notIn: ['VOLUME', 'ISSUE', 'ARTICLE'] as ReviewResourceType[] };

const RESOURCE_TYPES = [
  'VOLUME',
  'ISSUE',
  'ARTICLE',
  'SPECIAL_ISSUE',
  'CALL_FOR_PAPERS',
  'JOURNAL_PAGE',
  'JOURNAL_POLICY',
  'JOURNAL_NAVIGATION',
  'JOURNAL_ANNOUNCEMENT',
  'JOURNAL_PROFILE',
  'EDITORIAL_BOARD',
] as const;

const submitSchema = z.object({
  resourceType: z.enum(RESOURCE_TYPES),
  resourceId: z.string().uuid(),
  changeSummary: z.string().trim().max(1000).optional().nullable(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'CRITICAL']).optional(),
  forceOpenReview: z.boolean().optional(),
});

const decisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REQUEST_CHANGES', 'REJECT', 'UNDER_REVIEW', 'ESCALATE']),
  summary: z.string().trim().max(2000).optional().nullable(),
  reason: z.string().trim().max(2000).optional().nullable(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'CRITICAL']).optional(),
  deadline: z.string().trim().optional().nullable(),
  resubmissionRequired: z.boolean().optional(),
  fieldComments: z
    .array(
      z.object({
        fieldPath: z.string().trim().max(120).optional().nullable(),
        body: z.string().trim().min(2).max(2000),
      }),
    )
    .max(30)
    .optional(),
});

const submitChangesSchema = z.object({
  changeSummary: z.string().trim().min(3).max(4000),
  fieldPath: z.string().trim().max(120).optional().nullable(),
  referenceUrl: z.string().trim().max(500).optional().nullable(),
});

const commentSchema = z.object({
  journalId: z.string().uuid(),
  reviewRequestId: z.string().uuid().optional().nullable(),
  parentId: z.string().uuid().optional().nullable(),
  visibility: z.enum(['INTERNAL_SUPER_ADMIN', 'EDITOR_VISIBLE', 'GENERAL_JOURNAL']).optional(),
  fieldPath: z.string().trim().max(120).optional().nullable(),
  body: z.string().trim().min(2).max(4000),
});

const upsertPolicySchema = z.object({
  journalId: z.string().uuid().optional().nullable(),
  resourceType: z.enum(RESOURCE_TYPES),
  reviewMode: z.enum(['NOTIFICATION_ONLY', 'REVIEW_AFTER_PUBLICATION', 'APPROVAL_REQUIRED', 'RESTRICTED']),
  requireReasonOnReject: z.boolean().optional().default(true),
  defaultDeadlineDays: z.coerce.number().int().min(1).max(60).optional().default(5),
});

@Controller('supervisory')
export class SupervisoryController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly supervisory: SupervisoryService,
    private readonly audit: AuditService,
  ) {}

  // =========================================================
  // 1. SUPER ADMIN SUPERVISORY DASHBOARD OVERVIEW
  // =========================================================

  @Get('overview')
  @UseGuards(SuperAdminGuard)
  async getOverview() {
    const now = new Date();
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    const [
      journals,
      chiefRole,
      activeChiefAssignments,
      reviewCounts,
      approvedThisMonth,
      overdueCount,
      criticalCount,
      priorityQueue,
      changesRequested,
      recentActivity,
      recentDecisions,
      unreadMessages,
      pendingChiefInvites,
      expiredAppointments,
    ] = await Promise.all([
      this.prisma.journal.findMany({
        where: { deletedAt: null },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          acronym: true,
          status: true,
          isPublic: true,
          _count: { select: { volumes: true, issues: true, articles: true, manuscripts: true } },
        },
      }),
      this.prisma.role.findUnique({ where: { name: 'CHIEF_EDITOR' }, select: { id: true } }),
      this.prisma.userJournalAssignment.findMany({
        where: { isActive: true, status: 'ACTIVE' },
        include: {
          user: { select: { id: true, fullName: true, email: true } },
          role: { select: { name: true } },
        },
      }),
      this.prisma.reviewRequest.groupBy({
        by: ['status'],
        where: { resourceType: NON_PUBLICATION_FILTER },
        _count: { _all: true },
      }),
      this.prisma.reviewRequest.count({
        where: { resourceType: NON_PUBLICATION_FILTER, status: 'APPROVED', decidedAt: { gte: startOfMonth } },
      }),
      this.prisma.reviewRequest.count({
        where: {
          resourceType: NON_PUBLICATION_FILTER,
          status: { in: ['PENDING_REVIEW', 'UNDER_REVIEW', 'RESUBMITTED', 'CHANGES_REQUESTED'] },
          deadline: { lt: now },
        },
      }),
      this.prisma.reviewRequest.count({
        where: {
          resourceType: NON_PUBLICATION_FILTER,
          priority: 'CRITICAL',
          status: { in: ['PENDING_REVIEW', 'UNDER_REVIEW', 'RESUBMITTED', 'CHANGES_REQUESTED'] },
        },
      }),
      this.prisma.reviewRequest.findMany({
        where: {
          resourceType: NON_PUBLICATION_FILTER,
          status: { in: ['PENDING_REVIEW', 'UNDER_REVIEW', 'RESUBMITTED'] },
        },
        orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
        take: 10,
        include: {
          journal: { select: { id: true, acronym: true, name: true } },
          submittedBy: { select: { fullName: true, email: true } },
          versions: {
            orderBy: { versionNumber: 'desc' },
            take: 1,
            include: { submittedBy: { select: { fullName: true } } },
          },
        },
      }),
      this.prisma.reviewRequest.findMany({
        where: { resourceType: NON_PUBLICATION_FILTER, status: 'CHANGES_REQUESTED' },
        orderBy: { updatedAt: 'desc' },
        take: 8,
        include: {
          journal: { select: { id: true, acronym: true, name: true } },
          submittedBy: { select: { fullName: true, email: true } },
        },
      }),
      this.prisma.resourceActivityEvent.findMany({
        orderBy: { createdAt: 'desc' },
        take: 12,
        include: { journal: { select: { acronym: true } } },
      }),
      this.prisma.reviewDecision.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: {
          reviewRequest: {
            select: { id: true, referenceCode: true, resourceTitle: true, journal: { select: { acronym: true } } },
          },
          decidedBy: { select: { fullName: true } },
        },
      }),
      this.prisma.reviewComment.count({
        where: { isResolved: false, authorRole: { not: 'SUPER_ADMIN' } },
      }),
      this.prisma.userInvitation.count({
        where: { roleName: 'CHIEF_EDITOR', acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
      }),
      this.prisma.userJournalAssignment.count({
        where: { isActive: true, status: 'ACTIVE', appointmentEnd: { lt: now } },
      }),
    ]);

    const statusMap = new Map(reviewCounts.map((c) => [c.status, c._count._all]));
    const chiefByJournal = new Map<string, Array<{ fullName: string; email: string }>>();
    const uniqueChiefIds = new Set<string>();
    for (const a of activeChiefAssignments) {
      if (chiefRole && a.roleId === chiefRole.id) {
        uniqueChiefIds.add(a.userId);
        const list = chiefByJournal.get(a.journalId) ?? [];
        list.push({ fullName: a.user.fullName, email: a.user.email });
        chiefByJournal.set(a.journalId, list);
      }
    }

    const pendingReviews =
      (statusMap.get('PENDING_REVIEW') ?? 0) +
      (statusMap.get('UNDER_REVIEW') ?? 0) +
      (statusMap.get('RESUBMITTED') ?? 0) +
      (statusMap.get('SUBMITTED') ?? 0);

    const journalHealth = journals.map((j) => {
      const chiefs = chiefByJournal.get(j.id) ?? [];
      const pendingForJ = priorityQueue.filter((q) => q.journalId === j.id).length;
      return {
        ...j,
        chiefEditors: chiefs,
        hasChiefEditor: chiefs.length > 0,
        pendingReviewCount: pendingForJ,
      };
    });

    const unassignedJournals = journalHealth.filter((j) => !j.hasChiefEditor);

    const alerts: Array<{ severity: 'CRITICAL' | 'WARNING'; label: string; detail: string; href: string }> = [];
    if (unassignedJournals.length > 0) {
      alerts.push({
        severity: 'WARNING',
        label: `${unassignedJournals.length} unassigned journal(s)`,
        detail: unassignedJournals.slice(0, 4).map((j) => j.acronym).join(', '),
        href: '/platform-admin/assignments?status=UNASSIGNED',
      });
    }
    if (criticalCount > 0) {
      alerts.push({
        severity: 'CRITICAL',
        label: `${criticalCount} critical review item(s)`,
        detail: 'Escalated reviews requiring immediate Super Admin decision.',
        href: '/platform-admin/reviews?priority=CRITICAL',
      });
    }
    if (overdueCount > 0) {
      alerts.push({
        severity: 'CRITICAL',
        label: `${overdueCount} overdue review request(s)`,
        detail: 'Review or correction deadlines have passed.',
        href: '/platform-admin/reviews?overdue=true',
      });
    }
    if (expiredAppointments > 0) {
      alerts.push({
        severity: 'WARNING',
        label: `${expiredAppointments} expired appointment(s)`,
        detail: 'One or more active appointments are past their end date.',
        href: '/platform-admin/assignments',
      });
    }

    return {
      kpis: {
        totalJournals: journals.length,
        activeJournals: journals.filter((j) => j.status === 'ACTIVE').length,
        unassignedJournals: unassignedJournals.length,
        activeChiefEditors: uniqueChiefIds.size,
        pendingChiefInvites,
        totalPendingReviews: pendingReviews,
        newAwaitingReview: statusMap.get('PENDING_REVIEW') ?? 0,
        changesRequested: statusMap.get('CHANGES_REQUESTED') ?? 0,
        resubmitted: statusMap.get('RESUBMITTED') ?? 0,
        approvedThisMonth,
        rejectedTotal: statusMap.get('REJECTED') ?? 0,
        overdueReviews: overdueCount,
        criticalAlerts: criticalCount + overdueCount + (unassignedJournals.length > 0 ? 1 : 0),
        unreadDiscussions: unreadMessages,
      },
      priorityQueue: priorityQueue.map((r) => ({
        id: r.id,
        referenceCode: r.referenceCode,
        resourceType: r.resourceType,
        resourceTitle: r.resourceTitle,
        status: r.status,
        priority: r.priority,
        currentVersion: r.currentVersion,
        reviewMode: r.reviewMode,
        deadline: r.deadline?.toISOString() ?? null,
        submittedAt: r.submittedAt.toISOString(),
        journal: r.journal,
        submittedBy: r.submittedBy,
        latestSubmission: r.versions[0]
          ? {
              versionNumber: r.versions[0].versionNumber,
              changeSummary: r.versions[0].changeSummary,
              submittedByName: r.versions[0].submittedBy?.fullName ?? null,
              createdAt: r.versions[0].createdAt.toISOString(),
            }
          : null,
      })),
      changesRequested: changesRequested.map((r) => ({
        id: r.id,
        referenceCode: r.referenceCode,
        resourceType: r.resourceType,
        resourceTitle: r.resourceTitle,
        deadline: r.deadline?.toISOString() ?? null,
        journal: r.journal,
        submittedBy: r.submittedBy,
      })),
      journalHealth,
      alerts,
      recentActivity: recentActivity.map((a) => ({
        ...a,
        createdAt: a.createdAt.toISOString(),
      })),
      recentDecisions: recentDecisions.map((d) => ({
        id: d.id,
        decision: d.decision,
        summary: d.summary,
        reason: d.reason,
        createdAt: d.createdAt.toISOString(),
        decidedBy: d.decidedBy?.fullName ?? 'Super Admin',
        reviewRequest: d.reviewRequest,
      })),
    };
  }

  // =========================================================
  // 2. REVIEW QUEUE (SUPER ADMIN)
  // =========================================================

  @Get('reviews')
  @UseGuards(SuperAdminGuard)
  async listReviews(
    @Query('journalId') journalId?: string,
    @Query('resourceType') resourceType?: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('overdue') overdue?: string,
    @Query('q') q?: string,
    @Query('sort') sort?: string,
  ) {
    const now = new Date();
    const where: Prisma.ReviewRequestWhereInput = {
      ...(journalId ? { journalId } : {}),
      resourceType:
        resourceType && resourceType !== 'ALL'
          ? (resourceType as ReviewResourceType)
          : NON_PUBLICATION_FILTER,
      ...(status && status !== 'ALL' ? { status: status as ReviewRequestStatus } : {}),
      ...(priority && priority !== 'ALL' ? { priority: priority as ReviewPriority } : {}),
      ...(overdue === 'true'
        ? {
            deadline: { lt: now },
            status: { in: ['PENDING_REVIEW', 'UNDER_REVIEW', 'RESUBMITTED', 'CHANGES_REQUESTED'] },
          }
        : {}),
      ...(q?.trim()
        ? {
            OR: [
              { resourceTitle: { contains: q.trim(), mode: 'insensitive' } },
              { referenceCode: { contains: q.trim(), mode: 'insensitive' } },
              { journal: { name: { contains: q.trim(), mode: 'insensitive' } } },
              { journal: { acronym: { contains: q.trim(), mode: 'insensitive' } } },
              { submittedBy: { fullName: { contains: q.trim(), mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const orderBy: Prisma.ReviewRequestOrderByWithRelationInput[] =
      sort === 'oldest'
        ? [{ submittedAt: 'asc' }]
        : sort === 'priority'
          ? [{ priority: 'desc' }, { submittedAt: 'asc' }]
          : sort === 'deadline'
            ? [{ deadline: 'asc' }]
            : [{ submittedAt: 'desc' }];

    const [rows, counts] = await Promise.all([
      this.prisma.reviewRequest.findMany({
        where,
        orderBy,
        take: 150,
        include: {
          journal: { select: { id: true, name: true, acronym: true } },
          submittedBy: { select: { id: true, fullName: true, email: true } },
          versions: {
            orderBy: { versionNumber: 'desc' },
            take: 1,
            include: { submittedBy: { select: { fullName: true } } },
          },
          _count: { select: { comments: true, decisions: true, versions: true } },
        },
      }),
      this.prisma.reviewRequest.groupBy({
        by: ['status'],
        where: {
          ...(journalId ? { journalId } : {}),
          resourceType:
            resourceType && resourceType !== 'ALL'
              ? (resourceType as ReviewResourceType)
              : NON_PUBLICATION_FILTER,
        },
        _count: { _all: true },
      }),
    ]);

    const cMap = new Map(counts.map((c) => [c.status, c._count._all]));
    return {
      summary: {
        total: Array.from(cMap.values()).reduce((a, b) => a + b, 0),
        pending: (cMap.get('PENDING_REVIEW') ?? 0) + (cMap.get('UNDER_REVIEW') ?? 0),
        resubmitted: cMap.get('RESUBMITTED') ?? 0,
        changesRequested: cMap.get('CHANGES_REQUESTED') ?? 0,
        approved: cMap.get('APPROVED') ?? 0,
        rejected: cMap.get('REJECTED') ?? 0,
      },
      data: rows.map((r) => ({
        ...r,
        latestSubmission: r.versions[0]
          ? {
              versionNumber: r.versions[0].versionNumber,
              changeSummary: r.versions[0].changeSummary,
              submittedByName: r.versions[0].submittedBy?.fullName ?? null,
              createdAt: r.versions[0].createdAt.toISOString(),
            }
          : null,
        submittedAt: r.submittedAt.toISOString(),
        decidedAt: r.decidedAt?.toISOString() ?? null,
        deadline: r.deadline?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    };
  }

  // =========================================================
  // 3. CHIEF EDITOR FEEDBACK INBOX (STRICTLY JOURNAL-SCOPED & ZERO INTERNAL NOTES)
  // =========================================================

  @Get('feedback')
  async getMyFeedback(
    @CurrentAdmin() actor: RequestAdminContext,
    @Query('journalId') journalId?: string,
  ) {
    const isSuper = actor.roles.includes('SUPER_ADMIN');
    const isEditorial = actor.roles.some((r) =>
      ['CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD', 'JOURNAL_ADMIN'].includes(r),
    );
    if (!isSuper && !isEditorial) {
      throw new ForbiddenException('Editorial feedback is restricted to authorized editorial staff.');
    }

    const where: Prisma.ReviewRequestWhereInput = {};
    if (journalId) {
      assertJournalAccess(actor, journalId);
      where.journalId = journalId;
    } else if (!isSuper) {
      const assigned = actor.assignedJournalIds ?? [];
      if (assigned.length === 0) return { data: [], messages: [] };
      where.journalId = { in: assigned };
    }

    const [reviews, messages] = await Promise.all([
      this.prisma.reviewRequest.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        take: 100,
        include: {
          journal: { select: { id: true, name: true, acronym: true } },
          comments: {
            where: { visibility: { not: 'INTERNAL_SUPER_ADMIN' } },
            orderBy: { createdAt: 'desc' },
            take: 5,
            include: { author: { select: { fullName: true } } },
          },
          decisions: {
            orderBy: { createdAt: 'desc' },
            take: 3,
          },
        },
      }),
      this.prisma.reviewComment.findMany({
        where: {
          ...(journalId ? { journalId } : !isSuper ? { journalId: { in: actor.assignedJournalIds ?? [] } } : {}),
          visibility: { not: 'INTERNAL_SUPER_ADMIN' },
          isResolved: false,
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: {
          journal: { select: { acronym: true } },
          author: { select: { fullName: true } },
        },
      }),
    ]);

    return {
      data: reviews.map((r) => ({
        id: r.id,
        referenceCode: r.referenceCode,
        journal: r.journal,
        resourceType: r.resourceType,
        resourceId: r.resourceId,
        resourceTitle: r.resourceTitle,
        currentVersion: r.currentVersion,
        status: r.status,
        priority: r.priority,
        deadline: r.deadline?.toISOString() ?? null,
        currentDecision: r.currentDecision,
        decisionReason: r.decisionReason,
        updatedAt: r.updatedAt.toISOString(),
        comments: r.comments.map((c) => ({
          id: c.id,
          fieldPath: c.fieldPath,
          body: c.body,
          authorRole: c.authorRole,
          authorName: c.author?.fullName ?? 'Publisher',
          isResolved: c.isResolved,
          createdAt: c.createdAt.toISOString(),
        })),
      })),
      messages: messages.map((m) => ({
        ...m,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  // =========================================================
  // 4. REVIEW DETAIL WORKSPACE (STRICT CONFIDENTIALITY BOUNDARY)
  // =========================================================

  @Get('reviews/:id')
  async getReviewDetail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    const isSuper = actor.roles.includes('SUPER_ADMIN');
    const review = await this.prisma.reviewRequest.findUnique({
      where: { id },
      include: {
        journal: { select: { id: true, name: true, acronym: true, slug: true, status: true } },
        submittedBy: { select: { id: true, fullName: true, email: true } },
        assignedSupervisor: { select: { id: true, fullName: true, email: true } },
        versions: {
          orderBy: { versionNumber: 'desc' },
          include: { submittedBy: { select: { fullName: true, email: true } } },
        },
        comments: {
          where: isSuper ? undefined : { visibility: { not: 'INTERNAL_SUPER_ADMIN' } },
          orderBy: { createdAt: 'asc' },
          include: {
            author: { select: { id: true, fullName: true, email: true } },
            resolvedBy: { select: { fullName: true } },
          },
        },
        decisions: {
          orderBy: { createdAt: 'desc' },
          include: { decidedBy: { select: { fullName: true, email: true } } },
        },
      },
    });
    if (!review) throw new NotFoundException('Review request not found.');

    if (!isSuper) {
      if (!actor.roles.some((r) => ['CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD'].includes(r))) {
        throw new ForbiddenException('Insufficient permissions to inspect this review.');
      }
      assertJournalAccess(actor, review.journalId);
    }

    const live = await this.supervisory
      .fetchResourceSnapshot(review.resourceType, review.resourceId)
      .catch(() => null);

    return {
      ...review,
      liveSnapshot: live?.snapshot ?? null,
      submittedAt: review.submittedAt.toISOString(),
      decidedAt: review.decidedAt?.toISOString() ?? null,
      deadline: review.deadline?.toISOString() ?? null,
      createdAt: review.createdAt.toISOString(),
      updatedAt: review.updatedAt.toISOString(),
      versions: review.versions.map((v) => ({ ...v, createdAt: v.createdAt.toISOString() })),
      comments: review.comments.map((c) => ({
        ...c,
        createdAt: c.createdAt.toISOString(),
        resolvedAt: c.resolvedAt?.toISOString() ?? null,
      })),
      decisions: review.decisions.map((d) => ({
        ...d,
        deadline: d.deadline?.toISOString() ?? null,
        createdAt: d.createdAt.toISOString(),
      })),
    };
  }

  // =========================================================
  // 5. SUBMIT / RESUBMIT RESOURCE FOR PUBLISHER REVIEW
  // =========================================================

  @Post('submit')
  async submitResource(
    @Body(new ZodValidationPipe(submitSchema))
    body: z.infer<typeof submitSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    const canSubmit = actor.roles.some((r) =>
      ['CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR', 'JOURNAL_ADMIN', 'SUPER_ADMIN'].includes(r),
    );
    if (!canSubmit) {
      throw new ForbiddenException('Only authorized editorial staff can submit resources for publisher review.');
    }
    const { journalId } = await this.supervisory.fetchResourceSnapshot(
      body.resourceType as ReviewResourceType,
      body.resourceId,
    );
    assertJournalAccess(actor, journalId);

    return this.supervisory.submitForReview({
      actor,
      resourceType: body.resourceType as ReviewResourceType,
      resourceId: body.resourceId,
      changeSummary: body.changeSummary,
      priority: body.priority as ReviewPriority | undefined,
      forceOpenReview: body.forceOpenReview ?? true,
      notifyByEmail: true,
    });
  }

  // =========================================================
  // 6. SUPERVISOR DECISIONS (SUPER ADMIN ONLY)
  // =========================================================

  @Post('reviews/:id/decision')
  @UseGuards(SuperAdminGuard)
  async issueDecision(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(decisionSchema))
    body: z.infer<typeof decisionSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    return this.supervisory.applyDecision(id, actor, body, getClientIp(req));
  }

  // =========================================================
  // 7. COMMENTS & TWO-WAY COMMUNICATION
  // =========================================================

  @Post('reviews/:id/comments')
  async postReviewComment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { parentId?: string | null; visibility?: MessageVisibility; fieldPath?: string | null; body: string },
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    const isEditorial = actor.roles.some((r) =>
      ['SUPER_ADMIN', 'CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD'].includes(r),
    );
    if (!isEditorial) {
      throw new ForbiddenException('Supervisory comments are restricted to authorized editorial and publisher staff.');
    }
    if (!body?.body || body.body.trim().length < 2) {
      throw new BadRequestException('Comment text must be at least 2 characters.');
    }
    const rev = await this.prisma.reviewRequest.findUnique({ where: { id }, select: { journalId: true } });
    if (!rev) throw new NotFoundException('Review request not found.');
    if (!actor.roles.includes('SUPER_ADMIN')) {
      assertJournalAccess(actor, rev.journalId);
    }
    return this.supervisory.addComment(actor, {
      journalId: rev.journalId,
      reviewRequestId: id,
      parentId: body.parentId ?? null,
      visibility: body.visibility,
      fieldPath: body.fieldPath ?? null,
      body: body.body,
    });
  }

  @Patch('comments/:commentId/resolve')
  async resolveComment(
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Body() body: { resolved?: boolean },
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    const c = await this.prisma.reviewComment.findUnique({ where: { id: commentId } });
    if (!c) throw new NotFoundException('Comment not found.');
    if (!actor.roles.includes('SUPER_ADMIN')) {
      if (c.visibility === 'INTERNAL_SUPER_ADMIN') {
        throw new ForbiddenException('Not authorized.');
      }
      assertJournalAccess(actor, c.journalId);
    }
    const resolved = body?.resolved !== false;
    return this.prisma.reviewComment.update({
      where: { id: commentId },
      data: {
        isResolved: resolved,
        resolvedById: resolved ? actor.id : null,
        resolvedAt: resolved ? new Date() : null,
      },
    });
  }

  @Get('messages')
  async listMessages(
    @CurrentAdmin() actor: RequestAdminContext,
    @Query('journalId') journalId?: string,
    @Query('visibility') visibility?: string,
    @Query('unresolvedOnly') unresolvedOnly?: string,
  ) {
    const isSuper = actor.roles.includes('SUPER_ADMIN');
    const isEditorial = actor.roles.some((r) =>
      ['CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD', 'JOURNAL_ADMIN'].includes(r),
    );
    if (!isSuper && !isEditorial) {
      throw new ForbiddenException('Supervisory messaging is restricted to authorized editorial and publisher staff.');
    }
    const where: Prisma.ReviewCommentWhereInput = {
      ...(unresolvedOnly === 'true' ? { isResolved: false } : {}),
    };

    if (journalId) {
      if (!isSuper) assertJournalAccess(actor, journalId);
      where.journalId = journalId;
    } else if (!isSuper) {
      const assigned = actor.assignedJournalIds ?? [];
      if (assigned.length === 0) return { data: [] };
      where.journalId = { in: assigned };
    }

    if (!isSuper) {
      where.visibility = { not: 'INTERNAL_SUPER_ADMIN' };
    } else if (visibility && visibility !== 'ALL') {
      where.visibility = visibility as MessageVisibility;
    }

    const rows = await this.prisma.reviewComment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 150,
      include: {
        journal: { select: { id: true, acronym: true, name: true } },
        author: { select: { id: true, fullName: true, email: true } },
        reviewRequest: { select: { id: true, referenceCode: true, resourceTitle: true, status: true } },
      },
    });
    return {
      data: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        resolvedAt: r.resolvedAt?.toISOString() ?? null,
      })),
    };
  }

  @Post('messages')
  async postMessage(
    @Body(new ZodValidationPipe(commentSchema))
    body: z.infer<typeof commentSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    const isEditorial = actor.roles.some((r) =>
      ['SUPER_ADMIN', 'CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD', 'JOURNAL_ADMIN'].includes(r),
    );
    if (!isEditorial) {
      throw new ForbiddenException('Supervisory messaging is restricted to authorized editorial and publisher staff.');
    }
    if (!actor.roles.includes('SUPER_ADMIN')) {
      assertJournalAccess(actor, body.journalId);
    }
    return this.supervisory.addComment(actor, {
      journalId: body.journalId,
      reviewRequestId: body.reviewRequestId ?? null,
      parentId: body.parentId ?? null,
      visibility: body.visibility as MessageVisibility | undefined,
      fieldPath: body.fieldPath ?? null,
      body: body.body,
    });
  }

  // =========================================================
  // 8. PUBLISHER REVIEW POLICIES (SUPER ADMIN ONLY)
  // =========================================================

  @Get('policies')
  @UseGuards(SuperAdminGuard)
  async listPolicies(@Query('journalId') journalId?: string) {
    const [globalPolicies, journalOverrides, journals] = await Promise.all([
      this.prisma.supervisoryPolicy.findMany({
        where: { journalId: null },
        orderBy: { resourceType: 'asc' },
      }),
      this.prisma.supervisoryPolicy.findMany({
        where: journalId ? { journalId } : { journalId: { not: null } },
        orderBy: [{ resourceType: 'asc' }],
        include: { journal: { select: { id: true, acronym: true, name: true } } },
      }),
      this.prisma.journal.findMany({
        where: { deletedAt: null },
        orderBy: { acronym: 'asc' },
        select: { id: true, acronym: true, name: true },
      }),
    ]);
    return { globalPolicies, journalOverrides, journals };
  }

  @Put('policies')
  @UseGuards(SuperAdminGuard)
  async upsertPolicy(
    @Body(new ZodValidationPipe(upsertPolicySchema))
    body: z.infer<typeof upsertPolicySchema>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const targetJournalId = body.journalId ?? null;
    const existing = await this.prisma.supervisoryPolicy.findFirst({
      where: { journalId: targetJournalId, resourceType: body.resourceType as ReviewResourceType },
    });

    const saved = existing
      ? await this.prisma.supervisoryPolicy.update({
          where: { id: existing.id },
          data: {
            reviewMode: body.reviewMode as ReviewMode,
            requireReasonOnReject: body.requireReasonOnReject,
            defaultDeadlineDays: body.defaultDeadlineDays,
            updatedById: actor.id,
          },
        })
      : await this.prisma.supervisoryPolicy.create({
          data: {
            journalId: targetJournalId,
            resourceType: body.resourceType as ReviewResourceType,
            reviewMode: body.reviewMode as ReviewMode,
            requireReasonOnReject: body.requireReasonOnReject,
            defaultDeadlineDays: body.defaultDeadlineDays,
            updatedById: actor.id,
          },
        });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'supervisory.policy.updated',
      resourceType: 'supervisory_policy',
      resourceId: saved.id,
      ipAddress: getClientIp(req),
      metadata: {
        journalId: targetJournalId,
        resourceType: body.resourceType,
        reviewMode: body.reviewMode,
        defaultDeadlineDays: body.defaultDeadlineDays,
      },
    });
    return saved;
  }

  // =========================================================
  // 9. ACTIVITY TIMELINE & JOURNAL WEBSITE MONITORING
  // =========================================================

  @Get('activity')
  async getActivityTimeline(
    @CurrentAdmin() actor: RequestAdminContext,
    @Query('journalId') journalId?: string,
    @Query('resourceType') resourceType?: string,
  ) {
    const isSuper = actor.roles.includes('SUPER_ADMIN');
    const isEditorial = actor.roles.some((r) =>
      ['CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD', 'JOURNAL_ADMIN'].includes(r),
    );
    if (!isSuper && !isEditorial) {
      throw new ForbiddenException('Activity timeline is restricted to authorized editorial and publisher staff.');
    }
    const where: Prisma.ResourceActivityEventWhereInput = {
      ...(resourceType && resourceType !== 'ALL' ? { resourceType: resourceType as ReviewResourceType } : {}),
    };
    if (journalId) {
      if (!isSuper) assertJournalAccess(actor, journalId);
      where.journalId = journalId;
    } else if (!isSuper) {
      const assigned = actor.assignedJournalIds ?? [];
      if (assigned.length === 0) return { data: [] };
      where.journalId = { in: assigned };
    }

    const events = await this.prisma.resourceActivityEvent.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 150,
      include: { journal: { select: { id: true, acronym: true, name: true } } },
    });
    return {
      data: events.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
    };
  }

  @Get('journals/:journalId/monitoring')
  @UseGuards(SuperAdminGuard)
  async getJournalMonitoring(@Param('journalId', ParseUUIDPipe) journalId: string) {
    const journal = await this.prisma.journal.findUnique({
      where: { id: journalId },
      include: {
        navItems: { orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }] },
        announcements: { orderBy: { createdAt: 'desc' }, take: 15 },
      },
    });
    if (!journal) throw new NotFoundException('Journal not found.');

    // Combine global journal templates with journal-specific overrides/custom pages (same logic as public site)
    const [globalTemplates, journalRows, reviews, activity, chiefAssignments] = await Promise.all([
      this.prisma.journalPage.findMany({
        where: { journalId: null, scope: 'JOURNAL_TEMPLATE' },
        orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }],
      }),
      this.prisma.journalPage.findMany({
        where: { journalId, scope: 'JOURNAL' },
        orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }],
      }),
      this.prisma.reviewRequest.findMany({
        where: { journalId, resourceType: NON_PUBLICATION_FILTER },
        orderBy: { updatedAt: 'desc' },
        take: 40,
        include: {
          versions: {
            orderBy: { versionNumber: 'desc' },
            take: 1,
            include: { submittedBy: { select: { fullName: true } } },
          },
        },
      }),
      this.prisma.resourceActivityEvent.findMany({
        where: { journalId },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      this.prisma.userJournalAssignment.findMany({
        where: {
          journalId,
          isActive: true,
          status: 'ACTIVE',
          role: { name: 'CHIEF_EDITOR' },
        },
        include: { user: { select: { id: true, fullName: true, email: true } } },
      }),
    ]);

    const prefix = `${journal.slug}__`;
    const overrideMap = new Map<string, (typeof journalRows)[number]>();
    const customPages: Array<(typeof journalRows)[number]> = [];
    for (const row of journalRows) {
      const baseSlug = row.slug.startsWith(prefix) ? row.slug.slice(prefix.length) : row.slug;
      if (row.isCustom) customPages.push(row);
      else overrideMap.set(baseSlug, row);
    }

    const pages: Array<{
      id: string;
      baseSlug: string;
      title: string;
      slug: string;
      category: string;
      summary: string | null;
      contentHtml: string;
      seoTitle: string | null;
      seoDescription: string | null;
      isPublished: boolean;
      isCustom: boolean;
      isOverride: boolean;
      sourceType: 'template' | 'override' | 'custom';
      headingId: string | null;
      updatedAt: string;
      supervisoryReview: { id: string; referenceCode: string; status: string } | null;
    }> = [];

    const latestReviewByResource = new Map<string, { id: string; referenceCode: string; status: string }>();
    for (const r of reviews) {
      if (!latestReviewByResource.has(r.resourceId)) {
        latestReviewByResource.set(r.resourceId, {
          id: r.id,
          referenceCode: r.referenceCode,
          status: r.status,
        });
      }
    }

    for (const gp of globalTemplates) {
      const ov = overrideMap.get(gp.slug);
      overrideMap.delete(gp.slug);
      const eff = ov ?? gp;
      pages.push({
        id: eff.id,
        baseSlug: gp.slug,
        title: eff.title,
        slug: gp.slug,
        category: eff.category,
        summary: eff.summary,
        contentHtml: eff.contentHtml,
        seoTitle: eff.seoTitle,
        seoDescription: eff.seoDescription,
        isPublished: eff.isPublished,
        isCustom: false,
        isOverride: Boolean(ov),
        sourceType: ov ? 'override' : 'template',
        headingId: eff.headingId ?? null,
        updatedAt: eff.updatedAt.toISOString(),
        supervisoryReview: latestReviewByResource.get(eff.id) ?? null,
      });
    }
    for (const [baseSlug, row] of overrideMap.entries()) {
      pages.push({
        id: row.id,
        baseSlug,
        title: row.title,
        slug: baseSlug,
        category: row.category,
        summary: row.summary,
        contentHtml: row.contentHtml,
        seoTitle: row.seoTitle,
        seoDescription: row.seoDescription,
        isPublished: row.isPublished,
        isCustom: true,
        isOverride: true,
        sourceType: 'custom',
        headingId: row.headingId ?? null,
        updatedAt: row.updatedAt.toISOString(),
        supervisoryReview: latestReviewByResource.get(row.id) ?? null,
      });
    }
    for (const row of customPages) {
      const baseSlug = row.slug.startsWith(prefix) ? row.slug.slice(prefix.length) : row.slug;
      pages.push({
        id: row.id,
        baseSlug,
        title: row.title,
        slug: baseSlug,
        category: row.category,
        summary: row.summary,
        contentHtml: row.contentHtml,
        seoTitle: row.seoTitle,
        seoDescription: row.seoDescription,
        isPublished: row.isPublished,
        isCustom: true,
        isOverride: false,
        sourceType: 'custom',
        headingId: row.headingId ?? null,
        updatedAt: row.updatedAt.toISOString(),
        supervisoryReview: latestReviewByResource.get(row.id) ?? null,
      });
    }

    return {
      journal: {
        id: journal.id,
        name: journal.name,
        acronym: journal.acronym,
        slug: journal.slug,
        status: journal.status,
        isPublic: journal.isPublic,
        editorialEmail: journal.editorialEmail,
        shortDescription: journal.shortDescription,
        fullDescription: journal.fullDescription,
        aims: journal.aims,
        scope: journal.scope,
        submissionInstructions: journal.submissionInstructions,
        issnPrint: journal.issnPrint,
        issnOnline: journal.issnOnline,
        updatedAt: journal.updatedAt.toISOString(),
      },
      pages,
      navItems: journal.navItems.map((n) => ({
        id: n.id,
        label: n.label,
        itemType: n.itemType,
        parentId: n.parentId,
        pageSlug: n.pageSlug,
        url: n.url,
        isVisible: n.isVisible,
        displayOrder: n.displayOrder,
      })),
      navItemCount: journal.navItems.length,
      announcementCount: journal.announcements.length,
      chiefEditors: chiefAssignments.map((a) => a.user),
      reviews: reviews.map((r) => ({
        id: r.id,
        referenceCode: r.referenceCode,
        resourceType: r.resourceType,
        resourceTitle: r.resourceTitle,
        status: r.status,
        priority: r.priority,
        decisionReason: r.decisionReason,
        submittedAt: r.submittedAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        latestSubmission: r.versions[0]
          ? {
              versionNumber: r.versions[0].versionNumber,
              changeSummary: r.versions[0].changeSummary,
              submittedByName: r.versions[0].submittedBy?.fullName ?? null,
              createdAt: r.versions[0].createdAt.toISOString(),
            }
          : null,
      })),
      activity: activity.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
    };
  }

  /**
   * Chief Editor submits completed changes in response to a Super Admin change request.
   */
  @Post('reviews/:id/submit-changes')
  async submitChanges(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(submitChangesSchema))
    body: z.infer<typeof submitChangesSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const updated = await this.supervisory.submitChanges(
      id,
      actor,
      {
        changeSummary: body.changeSummary,
        fieldPath: body.fieldPath ?? null,
        referenceUrl: body.referenceUrl ?? null,
      },
      getClientIp(req),
    );
    return { reviewRequest: updated };
  }

  /**
   * Lets Super Admin send a change request for anything in a specific journal to its Chief Editor
   * (general quality/content request, specific page, profile, navigation, policy, volume, issue, article, etc.).
   */
  @Post('request-page-change')
  @UseGuards(SuperAdminGuard)
  async requestPageChange(
    @Body()
    body: {
      journalId: string;
      resourceType?: ReviewResourceType;
      resourceId?: string | null;
      title?: string | null;
      summary: string;
      fieldPath?: string | null;
      priority?: ReviewPriority;
      deadline?: string | null;
    },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    if (!body?.journalId || !body?.summary?.trim()) {
      throw new BadRequestException('journalId and change instructions summary are required.');
    }
    if (body.resourceType && ['VOLUME', 'ISSUE', 'ARTICLE'].includes(body.resourceType)) {
      throw new BadRequestException(
        'Use the dedicated Volumes & Articles review page (/platform-admin/publications) for volume, issue, or article approvals and change requests.',
      );
    }
    const created = await this.supervisory.createChangeRequest(
      actor,
      {
        journalId: body.journalId,
        resourceType: body.resourceType ?? 'JOURNAL_PROFILE',
        resourceId: body.resourceId ?? null,
        title: body.title ?? null,
        summary: body.summary.trim(),
        fieldPath: body.fieldPath ?? null,
        priority: body.priority ?? 'NORMAL',
        deadline: body.deadline ?? null,
      },
      getClientIp(req),
    );
    return { reviewRequest: created };
  }

  // =========================================================
  // 11. PUBLICATIONS REVIEW (VOLUMES → ISSUES → ARTICLES)
  // =========================================================

  @Get('publications')
  @UseGuards(SuperAdminGuard)
  async listPublicationsForReview(
    @Query('journalId') journalId?: string,
    @Query('status') statusFilter?: string,
  ) {
    const journals = await this.prisma.journal.findMany({
      where: {
        deletedAt: null,
        ...(journalId ? { id: journalId } : {}),
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        acronym: true,
        slug: true,
        status: true,
        volumes: {
          orderBy: [{ publicationYear: 'desc' }, { volumeNumber: 'desc' }],
          include: {
            issues: {
              orderBy: { issueNumber: 'asc' },
              include: {
                issueArticles: {
                  orderBy: { displayOrder: 'asc' },
                  include: {
                    article: {
                      include: {
                        articleAuthors: {
                          orderBy: { authorOrder: 'asc' },
                          include: { author: { select: { fullName: true, affiliation: true } } },
                        },
                        articleFiles: {
                          where: { isCurrent: true },
                          include: { mediaFile: { select: { id: true, originalName: true, mimeType: true } } },
                        },
                      },
                    },
                  },
                },
              },
            },
            articles: {
              where: { deletedAt: null },
              orderBy: { createdAt: 'desc' },
              include: {
                articleAuthors: {
                  orderBy: { authorOrder: 'asc' },
                  include: { author: { select: { fullName: true, affiliation: true } } },
                },
                articleFiles: {
                  where: { isCurrent: true },
                  include: { mediaFile: { select: { id: true, originalName: true, mimeType: true } } },
                },
              },
            },
          },
        },
      },
    });

    const pubReviews = await this.prisma.reviewRequest.findMany({
      where: {
        resourceType: { in: ['VOLUME', 'ISSUE', 'ARTICLE'] },
        ...(journalId ? { journalId } : {}),
      },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        referenceCode: true,
        resourceType: true,
        resourceId: true,
        status: true,
        currentVersion: true,
        decisionReason: true,
        submittedAt: true,
        decidedAt: true,
      },
    });

    const reviewByKey = new Map<
      string,
      {
        id: string;
        referenceCode: string;
        status: string;
        currentVersion: number;
        decisionReason: string | null;
        submittedAt: string;
        decidedAt: string | null;
      }
    >();
    for (const r of pubReviews) {
      const key = `${r.resourceType}:${r.resourceId}`;
      if (!reviewByKey.has(key)) {
        reviewByKey.set(key, {
          id: r.id,
          referenceCode: r.referenceCode,
          status: r.status,
          currentVersion: r.currentVersion,
          decisionReason: r.decisionReason,
          submittedAt: r.submittedAt.toISOString(),
          decidedAt: r.decidedAt?.toISOString() ?? null,
        });
      }
    }

    const matchesStatus = (approvalStatus: string | undefined) => {
      if (!statusFilter || statusFilter === 'ALL') return true;
      if (statusFilter === 'PENDING') {
        return ['PENDING_REVIEW', 'UNDER_REVIEW', 'RESUBMITTED', 'SUBMITTED'].includes(approvalStatus || '');
      }
      if (statusFilter === 'NOT_SUBMITTED') return !approvalStatus;
      return approvalStatus === statusFilter;
    };

    const serializeArticle = (a: {
      id: string;
      title: string;
      slug: string;
      abstract: string;
      keywords: string[];
      articleType: string;
      doi: string | null;
      pageRange: string | null;
      status: string;
      publicationDate: Date | null;
      publishedAt: Date | null;
      articleAuthors: Array<{ author: { fullName: string; affiliation: string | null } }>;
      articleFiles: Array<{ role: string; mediaFile: { id: string; originalName: string; mimeType: string } }>;
    }) => {
      const pdf = a.articleFiles.find((f) => f.role === 'MAIN_PDF') ?? a.articleFiles[0] ?? null;
      return {
        id: a.id,
        title: a.title,
        slug: a.slug,
        abstract: a.abstract,
        keywords: a.keywords,
        articleType: a.articleType,
        doi: a.doi,
        pageRange: a.pageRange,
        status: a.status,
        publicationDate: a.publicationDate?.toISOString() ?? null,
        publishedAt: a.publishedAt?.toISOString() ?? null,
        authors: a.articleAuthors.map((x) =>
          x.author.affiliation ? `${x.author.fullName} (${x.author.affiliation})` : x.author.fullName,
        ),
        pdfFileId: pdf?.mediaFile.id ?? null,
        pdfFileName: pdf?.mediaFile.originalName ?? null,
        approval: reviewByKey.get(`ARTICLE:${a.id}`) ?? null,
      };
    };

    let totalVolumes = 0;
    let totalIssues = 0;
    let totalArticles = 0;
    let awaitingApproval = 0;
    let approvedCount = 0;
    let changesRequestedCount = 0;

    const countApproval = (ap: { status: string } | null) => {
      if (!ap) return;
      if (['PENDING_REVIEW', 'UNDER_REVIEW', 'RESUBMITTED', 'SUBMITTED'].includes(ap.status)) awaitingApproval += 1;
      else if (ap.status === 'APPROVED') approvedCount += 1;
      else if (ap.status === 'CHANGES_REQUESTED') changesRequestedCount += 1;
    };

    const data = journals.map((j) => {
      const volumes = j.volumes
        .map((v) => {
          totalVolumes += 1;
          const vApproval = reviewByKey.get(`VOLUME:${v.id}`) ?? null;
          countApproval(vApproval);

          const issueArticleIds = new Set<string>();
          const issues = v.issues.map((iss) => {
            totalIssues += 1;
            const iApproval = reviewByKey.get(`ISSUE:${iss.id}`) ?? null;
            countApproval(iApproval);

            const arts = iss.issueArticles
              .map((ia) => ia.article)
              .filter((a) => !a.deletedAt)
              .map((a) => {
                issueArticleIds.add(a.id);
                totalArticles += 1;
                const serialized = serializeArticle(a);
                countApproval(serialized.approval);
                return serialized;
              });

            return {
              id: iss.id,
              issueNumber: iss.issueNumber,
              title: iss.title,
              slug: iss.slug,
              publicationYear: iss.publicationYear,
              publicationDate: iss.publicationDate?.toISOString() ?? null,
              description: iss.description,
              editorialNote: iss.editorialNote,
              issueDoi: iss.issueDoi,
              isSpecialIssue: iss.isSpecialIssue,
              status: iss.status,
              publishedAt: iss.publishedAt?.toISOString() ?? null,
              approval: iApproval,
              articles: arts,
            };
          });

          const unassignedArticles = v.articles
            .filter((a) => !issueArticleIds.has(a.id))
            .map((a) => {
              totalArticles += 1;
              const serialized = serializeArticle(a);
              countApproval(serialized.approval);
              return serialized;
            });

          return {
            id: v.id,
            volumeNumber: v.volumeNumber,
            publicationYear: v.publicationYear,
            title: v.title,
            description: v.description,
            status: v.status,
            startDate: v.startDate?.toISOString() ?? null,
            endDate: v.endDate?.toISOString() ?? null,
            approval: vApproval,
            issues,
            unassignedArticles,
          };
        })
        .filter((v) => {
          if (!statusFilter || statusFilter === 'ALL') return true;
          if (matchesStatus(v.approval?.status)) return true;
          if (v.issues.some((i) => matchesStatus(i.approval?.status) || i.articles.some((a) => matchesStatus(a.approval?.status)))) {
            return true;
          }
          if (v.unassignedArticles.some((a) => matchesStatus(a.approval?.status))) return true;
          return false;
        });

      return {
        id: j.id,
        name: j.name,
        acronym: j.acronym,
        slug: j.slug,
        status: j.status,
        volumes,
      };
    });

    return {
      summary: {
        totalJournals: journals.length,
        totalVolumes,
        totalIssues,
        totalArticles,
        awaitingApproval,
        approvedCount,
        changesRequestedCount,
      },
      data,
    };
  }

  @Get('articles/:id')
  @UseGuards(SuperAdminGuard)
  async getArticleForReview(@Param('id', ParseUUIDPipe) id: string) {
    const a = await this.prisma.article.findUnique({
      where: { id },
      include: {
        journal: { select: { id: true, name: true, acronym: true, slug: true } },
        volume: { select: { id: true, volumeNumber: true, publicationYear: true, title: true } },
        primaryIssue: { select: { id: true, issueNumber: true, title: true, slug: true } },
        articleAuthors: {
          orderBy: { authorOrder: 'asc' },
          include: { author: true },
        },
        articleFiles: {
          where: { isCurrent: true },
          include: { mediaFile: true },
        },
      },
    });
    if (!a) throw new NotFoundException('Article not found.');

    const reviews = await this.prisma.reviewRequest.findMany({
      where: { resourceType: 'ARTICLE', resourceId: id },
      orderBy: { updatedAt: 'desc' },
      include: {
        decisions: {
          orderBy: { createdAt: 'desc' },
          include: { decidedBy: { select: { fullName: true } } },
        },
      },
    });

    return {
      ...a,
      publicationDate: a.publicationDate?.toISOString() ?? null,
      receivedDate: a.receivedDate?.toISOString() ?? null,
      revisedDate: a.revisedDate?.toISOString() ?? null,
      acceptedDate: a.acceptedDate?.toISOString() ?? null,
      publishedAt: a.publishedAt?.toISOString() ?? null,
      authors: a.articleAuthors.map((aa) => ({
        fullName: aa.author.fullName,
        email: aa.author.email,
        affiliation: aa.author.affiliation,
        orcid: aa.author.orcid,
        country: aa.author.country,
        isCorresponding: aa.isCorresponding,
      })),
      files: a.articleFiles.map((f) => ({
        id: f.mediaFile.id,
        role: f.role,
        label: f.label,
        version: f.version,
        originalName: f.mediaFile.originalName,
        mimeType: f.mediaFile.mimeType,
        sizeBytes: f.mediaFile.sizeBytes,
      })),
      reviews: reviews.map((r) => ({
        id: r.id,
        referenceCode: r.referenceCode,
        status: r.status,
        decisionReason: r.decisionReason,
        submittedAt: r.submittedAt.toISOString(),
        decidedAt: r.decidedAt?.toISOString() ?? null,
        decisions: r.decisions.map((d) => ({
          id: d.id,
          decision: d.decision,
          summary: d.summary,
          reason: d.reason,
          decidedByName: d.decidedBy?.fullName ?? 'Super Admin',
          createdAt: d.createdAt.toISOString(),
        })),
      })),
    };
  }

  /**
   * Chief Editor submits an entire Volume along with all its attached Issues & Articles for Super Admin approval.
   */
  @Post('publications/submit-volume')
  async submitVolumeBundle(
    @Body() body: { volumeId: string; changeSummary?: string | null },
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    if (!body?.volumeId) throw new BadRequestException('volumeId is required.');
    const canSubmit = actor.roles.some((r) =>
      ['CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR', 'JOURNAL_ADMIN', 'SUPER_ADMIN'].includes(r),
    );
    if (!canSubmit) throw new ForbiddenException('Not authorized to submit volumes for approval.');

    const vol = await this.prisma.volume.findUnique({
      where: { id: body.volumeId },
      include: {
        issues: {
          include: {
            issueArticles: { select: { articleId: true } },
          },
        },
        articles: { where: { deletedAt: null }, select: { id: true } },
      },
    });
    if (!vol || !vol.journalId) throw new NotFoundException('Volume not found.');
    assertJournalAccess(actor, vol.journalId);

    const summary = body.changeSummary?.trim() || `Volume ${vol.volumeNumber} (${vol.publicationYear}) submitted with issues and articles for approval.`;
    const volRes = await this.supervisory.submitForReview({
      actor,
      resourceType: 'VOLUME',
      resourceId: vol.id,
      changeSummary: summary,
      forceOpenReview: true,
      notifyByEmail: true,
    });

    const articleIds = new Set<string>();
    for (const a of vol.articles) articleIds.add(a.id);

    let submittedIssues = 0;
    for (const iss of vol.issues) {
      await this.supervisory.submitForReview({
        actor,
        resourceType: 'ISSUE',
        resourceId: iss.id,
        changeSummary: `Submitted as part of Volume ${vol.volumeNumber}.`,
        forceOpenReview: true,
        notifyByEmail: false,
      });
      submittedIssues += 1;
      for (const ia of iss.issueArticles) articleIds.add(ia.articleId);
    }

    let submittedArticles = 0;
    for (const aId of articleIds) {
      await this.supervisory.submitForReview({
        actor,
        resourceType: 'ARTICLE',
        resourceId: aId,
        changeSummary: `Submitted as part of Volume ${vol.volumeNumber}.`,
        forceOpenReview: true,
        notifyByEmail: false,
      });
      submittedArticles += 1;
    }

    return {
      volumeReviewId: volRes.reviewRequest?.id ?? null,
      submittedIssues,
      submittedArticles,
    };
  }

  /**
   * Super Admin approves or requests changes on any single Volume, Issue, or Article.
   */
  @Post('publications/decide')
  @UseGuards(SuperAdminGuard)
  async decidePublicationItem(
    @Body()
    body: {
      resourceType: 'VOLUME' | 'ISSUE' | 'ARTICLE';
      resourceId: string;
      decision: 'APPROVE' | 'REQUEST_CHANGES';
      reason?: string | null;
    },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    if (!body?.resourceType || !body?.resourceId || !['APPROVE', 'REQUEST_CHANGES'].includes(body.decision)) {
      throw new BadRequestException('resourceType, resourceId, and decision (APPROVE | REQUEST_CHANGES) are required.');
    }
    if (body.decision === 'REQUEST_CHANGES' && !body.reason?.trim()) {
      throw new BadRequestException('Please tell the Chief Editor what needs to be changed.');
    }

    const { journalId, title, snapshot } = await this.supervisory.fetchResourceSnapshot(
      body.resourceType,
      body.resourceId,
    );

    let existing = await this.prisma.reviewRequest.findFirst({
      where: { resourceType: body.resourceType, resourceId: body.resourceId },
      orderBy: { updatedAt: 'desc' },
    });

    if (!existing) {
      existing = await this.prisma.$transaction(async (tx) => {
        const created = await tx.reviewRequest.create({
          data: {
            referenceCode: `PUB-${body.resourceType.slice(0, 3)}-${Math.floor(10000 + Math.random() * 90000)}`,
            journalId,
            resourceType: body.resourceType,
            resourceId: body.resourceId,
            resourceTitle: title,
            currentVersion: 1,
            submittedById: actor.id,
            assignedSupervisorId: actor.id,
            reviewMode: 'APPROVAL_REQUIRED',
            status: 'PENDING_REVIEW',
            priority: 'NORMAL',
          },
        });
        await tx.reviewRequestVersion.create({
          data: {
            reviewRequestId: created.id,
            versionNumber: 1,
            snapshotJson: snapshot as Prisma.InputJsonValue,
            changedFields: [],
            changeSummary: 'Opened from Super Admin Publication Review.',
            submittedById: actor.id,
          },
        });
        return created;
      });
    } else if (body.decision === 'APPROVE' && existing.status === 'CHANGES_REQUESTED') {
      // Allow direct publication approval from Review Publications screen after inspecting live content
      await this.prisma.reviewRequest.update({
        where: { id: existing.id },
        data: { status: 'PENDING_REVIEW' },
      });
    }

    const updated = await this.supervisory.applyDecision(
      existing.id,
      actor,
      {
        decision: body.decision,
        summary: body.decision === 'APPROVE' ? (body.reason?.trim() || 'Approved for publishing by Super Admin.') : body.reason?.trim(),
        reason: body.decision === 'REQUEST_CHANGES' ? body.reason?.trim() : null,
      },
      getClientIp(req),
    );
    return { reviewRequest: updated };
  }

  /**
   * Super Admin approves an entire Volume together with all its Issues and Articles in one click.
   */
  @Post('publications/approve-volume')
  @UseGuards(SuperAdminGuard)
  async approveVolumeBundle(
    @Body() body: { volumeId: string; note?: string | null },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    if (!body?.volumeId) throw new BadRequestException('volumeId is required.');
    const vol = await this.prisma.volume.findUnique({
      where: { id: body.volumeId },
      include: {
        issues: {
          include: { issueArticles: { select: { articleId: true } } },
        },
        articles: { where: { deletedAt: null }, select: { id: true } },
      },
    });
    if (!vol || !vol.journalId) throw new NotFoundException('Volume not found.');

    const note = body.note?.trim() || `Approved Volume ${vol.volumeNumber} with all issues & articles for publishing.`;
    await this.decidePublicationItem(
      { resourceType: 'VOLUME', resourceId: vol.id, decision: 'APPROVE', reason: note },
      actor,
      req,
    );

    const articleIds = new Set<string>(vol.articles.map((a) => a.id));
    let approvedIssues = 0;
    for (const iss of vol.issues) {
      await this.decidePublicationItem(
        { resourceType: 'ISSUE', resourceId: iss.id, decision: 'APPROVE', reason: note },
        actor,
        req,
      );
      approvedIssues += 1;
      for (const ia of iss.issueArticles) articleIds.add(ia.articleId);
    }

    let approvedArticles = 0;
    for (const aId of articleIds) {
      await this.decidePublicationItem(
        { resourceType: 'ARTICLE', resourceId: aId, decision: 'APPROVE', reason: note },
        actor,
        req,
      );
      approvedArticles += 1;
    }

    return { approved: true, approvedIssues, approvedArticles };
  }

  @Get('manuscripts')
  @UseGuards(SuperAdminGuard)
  async monitorManuscripts(
    @Query('journalId') journalId?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    const now = new Date();
    const rows = await this.prisma.manuscript.findMany({
      where: {
        ...(journalId ? { journalId } : {}),
        ...(status && status !== 'ALL' ? { status: status as never } : {}),
        ...(q?.trim()
          ? {
              OR: [
                { manuscriptNumber: { contains: q.trim(), mode: 'insensitive' } },
                { title: { contains: q.trim(), mode: 'insensitive' } },
                { author: { fullName: { contains: q.trim(), mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 120,
      include: {
        journal: { select: { id: true, acronym: true, name: true } },
        author: { select: { fullName: true, email: true } },
        assignedEditor: { select: { fullName: true, email: true } },
        assignments: { select: { status: true, deadline: true } },
      },
    });
    return {
      data: rows.map((m) => ({
        id: m.id,
        manuscriptNumber: m.manuscriptNumber,
        title: m.title,
        status: m.status,
        journal: m.journal,
        author: m.author,
        assignedEditor: m.assignedEditor,
        reviewerTotal: m.assignments.length,
        reviewsSubmitted: m.assignments.filter((a) => a.status === 'SUBMITTED').length,
        overdueReviews: m.assignments.filter(
          (a) => a.status === 'OVERDUE' || (['INVITED', 'ACCEPTED', 'IN_PROGRESS'].includes(a.status) && a.deadline < now),
        ).length,
        submittedAt: m.submittedAt?.toISOString() ?? null,
        updatedAt: m.updatedAt.toISOString(),
      })),
    };
  }
}
