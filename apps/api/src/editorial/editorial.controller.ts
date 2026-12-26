import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import type { ManuscriptStatus, ReviewRecommendation } from '@prisma/client';
import { z } from 'zod';
import { PERMISSIONS } from '@ijfma/shared-types';
import { createInvitationSchema } from '@ijfma/validation';
import {
  CurrentAdmin,
  RequirePermissions,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { generateOpaqueToken, sha256Hex } from '../common/security';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { MailerService } from '../mailer/mailer.module';
import { StorageService } from '../storage/storage.module';
import { assertJournalAccess } from '../auth/guards';
import {
  anonymizeManuscriptForReviewer,
  canTransitionManuscript,
  hasEditorialStaffRole,
  isGlobalAdmin,
  resolveEditorialDelegations,
  type EditorialDelegations,
} from './workflow';

const createManuscriptSchema = z.object({
  journalId: z.string().uuid(),
  title: z.string().trim().min(5).max(400),
  abstract: z.string().trim().min(20).max(12000),
  keywords: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  articleType: z
    .enum([
      'ORIGINAL_RESEARCH',
      'REVIEW_ARTICLE',
      'SYSTEMATIC_LITERATURE_REVIEW',
      'SURVEY_ARTICLE',
      'SHORT_COMMUNICATION',
      'TECHNICAL_NOTE',
      'PERSPECTIVE_ARTICLE',
    ])
    .default('ORIGINAL_RESEARCH'),
  subjectArea: z.string().trim().max(160).optional().nullable(),
  coAuthors: z
    .array(
      z.object({
        fullName: z.string().trim().min(2).max(140),
        email: z.string().trim().email().optional().nullable(),
        affiliation: z.string().trim().max(220).optional().nullable(),
        orcid: z.string().trim().max(80).optional().nullable(),
      }),
    )
    .max(30)
    .default([]),
  coverLetter: z.string().trim().max(8000).optional().nullable(),
  conflictDeclaration: z.string().trim().max(4000).optional().nullable(),
  mediaFileId: z.string().uuid().optional().nullable(),
  submitImmediately: z.boolean().optional().default(true),
});

const transitionSchema = z.object({
  toStatus: z.enum([
    'DRAFT', 'SUBMITTED', 'VALIDATION', 'INITIAL_SCREENING', 'AWAITING_EDITOR',
    'EDITOR_ASSIGNED', 'REVIEWER_SELECTION', 'REVIEWER_INVITED', 'UNDER_REVIEW',
    'REVIEWS_RECEIVED', 'EDITORIAL_ASSESSMENT', 'DECISION_PENDING',
    'REVISION_REQUESTED', 'REVISED_SUBMITTED', 'RE_REVIEW',
    'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'PRODUCTION',
  ]),
  note: z.string().trim().max(2000).optional(),
});

const assignEditorSchema = z.object({
  editorId: z.string().uuid(),
  note: z.string().trim().max(1000).optional(),
});

const reviseSchema = z.object({
  mediaFileId: z.string().uuid().optional().nullable(),
  authorResponse: z.string().trim().min(10).max(12000),
});

const recommendationSchema = z.object({
  recommendation: z.enum(['ACCEPT', 'MINOR_REVISION', 'MAJOR_REVISION', 'REJECT']),
  notes: z.string().trim().min(10).max(8000),
  isConfidential: z.boolean().optional().default(true),
});

const decisionSchema = z.object({
  decision: z.enum(['ACCEPTED', 'REJECTED', 'REVISION_REQUESTED']),
  decisionLetter: z.string().trim().min(10).max(12000),
  revisionDeadlineDays: z.coerce.number().int().min(3).max(180).optional(),
  releaseReviewsToAuthor: z.boolean().optional().default(false),
});

const inviteReviewerSchema = z.object({
  reviewerId: z.string().uuid(),
  deadlineDays: z.coerce.number().int().min(3).max(90).default(14),
});

const inviteReviewerByEmailSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  fullName: z.string().trim().min(2).max(140),
  deadlineDays: z.coerce.number().int().min(3).max(90).default(14),
  message: z.string().trim().max(1000).optional().nullable(),
});

const respondAssignmentSchema = z.object({
  action: z.enum(['ACCEPT', 'DECLINE', 'RECUSE']),
  coiDeclared: z.boolean().optional().default(false),
  coiNotes: z.string().trim().max(1500).optional().nullable(),
  declineReason: z.string().trim().max(1500).optional().nullable(),
});

const submitReviewSchema = z.object({
  recommendation: z.enum(['ACCEPT', 'MINOR_REVISION', 'MAJOR_REVISION', 'REJECT']),
  commentsToAuthor: z.string().trim().min(20).max(15000),
  confidentialCommentsToEditor: z.string().trim().max(10000).optional().nullable(),
  questionnaire: z.record(z.string(), z.unknown()).optional().default({}),
  isDraft: z.boolean().optional().default(false),
});

const extensionRequestSchema = z.object({
  days: z.coerce.number().int().min(1).max(60),
});

const updateBoardMemberSchema = z.object({
  isActive: z.boolean().optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED', 'ENDED']).optional(),
  designation: z.string().trim().max(120).optional().nullable(),
  expertise: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  appointmentStart: z.string().optional().nullable(),
  appointmentEnd: z.string().optional().nullable(),
  permissionsOverride: z.record(z.string(), z.boolean()).optional().nullable(),
});

const operationalJournalProfileSchema = z.object({
  shortDescription: z.string().trim().max(800).optional().nullable(),
  fullDescription: z.string().trim().max(10000).optional().nullable(),
  aims: z.string().trim().max(6000).optional().nullable(),
  scope: z.string().trim().max(10000).optional().nullable(),
  keywords: z.array(z.string().trim().min(1).max(100)).max(40).optional(),
  subjectCategories: z.array(z.string().trim().min(1).max(120)).max(25).optional(),
  editorialEmail: z.string().trim().email().optional().nullable(),
  contactInfo: z.string().trim().max(1000).optional().nullable(),
  submissionInstructions: z.string().trim().max(6000).optional().nullable(),
  submissionNotice: z.string().trim().max(1000).optional().nullable(),
});

function portalBaseUrl(config: ConfigService): string {
  return (config.get<string>('ADMIN_APP_URL') || 'http://localhost:3001').replace(/\/$/, '');
}

// =========================================================
// INVITATIONS & JOURNAL TEAM
// =========================================================

@Controller('editorial')
export class InvitationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly mailer: MailerService,
  ) {}

  @Get('invitations')
  async listInvitations(
    @CurrentAdmin() actor: RequestAdminContext,
    @Query('journalId') journalId?: string,
  ) {
    if (!isGlobalAdmin(actor.roles) && !actor.roles.includes('CHIEF_EDITOR')) {
      throw new ForbiddenException('Insufficient permissions to view invitations.');
    }
    const where: Record<string, unknown> = {};
    if (journalId) {
      assertJournalAccess(actor, journalId);
      where.journalId = journalId;
    } else if (!isGlobalAdmin(actor.roles)) {
      where.journalId = { in: actor.assignedJournalIds ?? [] };
    }

    const list = await this.prisma.userInvitation.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { journal: { select: { id: true, name: true, acronym: true } } },
    });
    return {
      data: list.map((i) => ({
        id: i.id,
        email: i.email,
        fullName: i.fullName,
        roleName: i.roleName,
        journal: i.journal,
        expiresAt: i.expiresAt.toISOString(),
        acceptedAt: i.acceptedAt?.toISOString() ?? null,
        revokedAt: i.revokedAt?.toISOString() ?? null,
        createdAt: i.createdAt.toISOString(),
      })),
    };
  }

  @Post('invitations')
  async createInvitation(
    @Body(new ZodValidationPipe(createInvitationSchema))
    body: {
      email: string;
      fullName: string;
      roleName: string;
      designation?: string | null;
      expertise?: string[];
      journalId?: string | null;
      permissionsOverride?: Record<string, boolean> | null;
      appointmentStart?: string | null;
      appointmentEnd?: string | null;
      message?: string | null;
      expiryDays?: number;
    },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const global = isGlobalAdmin(actor.roles);
    const isChief = actor.roles.includes('CHIEF_EDITOR');

    if (!global && !isChief) {
      throw new ForbiddenException('Only Super Admin or Chief Editor may invite editorial staff.');
    }
    if (!global) {
      if (!body.journalId) {
        throw new BadRequestException('Journal ID is required for journal-level invitations.');
      }
      assertJournalAccess(actor, body.journalId);
      if (['PUBLISHER_ADMIN', 'JOURNAL_ADMIN', 'CHIEF_EDITOR'].includes(body.roleName)) {
        throw new ForbiddenException('Only a Super Administrator may assign Chief Editor or Admin roles.');
      }
    }

    let journal: { id: string; name: string; acronym: string } | null = null;
    if (body.journalId) {
      journal = await this.prisma.journal.findFirst({
        where: { id: body.journalId, deletedAt: null },
        select: { id: true, name: true, acronym: true },
      });
      if (!journal) throw new NotFoundException('Journal not found.');
    }

    const email = body.email.trim().toLowerCase();
    const existingPending = await this.prisma.userInvitation.findFirst({
      where: {
        email,
        roleName: body.roleName,
        journalId: body.journalId ?? null,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (existingPending) {
      throw new ConflictException('An active pending invitation already exists for this email and role.');
    }

    const rawToken = generateOpaqueToken(32);
    const expiryDays = body.expiryDays ?? 7;
    const expiresAt = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000);

    const inv = await this.prisma.userInvitation.create({
      data: {
        email,
        fullName: body.fullName.trim(),
        roleName: body.roleName,
        designation: body.designation ?? null,
        expertise: body.expertise ?? [],
        journalId: body.journalId ?? null,
        permissionsOverride: body.permissionsOverride ?? undefined,
        appointmentStart: body.appointmentStart ? new Date(body.appointmentStart) : null,
        appointmentEnd: body.appointmentEnd ? new Date(body.appointmentEnd) : null,
        tokenHash: sha256Hex(rawToken),
        invitedById: actor.id,
        message: body.message ?? null,
        expiresAt,
      },
    });

    const acceptUrl = `${portalBaseUrl(this.config)}/invitations/accept?token=${encodeURIComponent(rawToken)}`;
    const delivery = await this.mailer.sendEditorialInvitation(email, {
      userName: body.fullName.trim(),
      roleLabel: body.roleName.replace(/_/g, ' '),
      journalName: journal?.name,
      acceptUrl,
      expiryDays,
      message: body.message,
      journalId: journal?.id,
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'editorial.invitation_created',
      resourceType: 'user_invitation',
      resourceId: inv.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: {
        email,
        roleName: body.roleName,
        journalId: body.journalId,
        emailSent: delivery.sent,
      },
    });

    return {
      id: inv.id,
      email: inv.email,
      roleName: inv.roleName,
      journal,
      expiresAt: inv.expiresAt.toISOString(),
      emailSent: delivery.sent,
      emailError: delivery.sent ? undefined : delivery.error,
    };
  }

  @Delete('invitations/:id')
  async revokeInvitation(
    @Param('id') id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const inv = await this.prisma.userInvitation.findUnique({ where: { id } });
    if (!inv || inv.revokedAt || inv.acceptedAt) throw new NotFoundException('Pending invitation not found.');
    if (!isGlobalAdmin(actor.roles)) {
      if (!inv.journalId) throw new ForbiddenException('Insufficient permissions.');
      assertJournalAccess(actor, inv.journalId);
    }

    await this.prisma.userInvitation.update({
      where: { id },
      data: { revokedAt: new Date() },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'editorial.invitation_revoked',
      resourceType: 'user_invitation',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });

    return { revoked: true };
  }

  @Get('journals/:journalId/team')
  async getJournalTeam(
    @Param('journalId') journalId: string,
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    if (!hasEditorialStaffRole(actor.roles)) {
      throw new ForbiddenException('Editorial staff access required.');
    }
    assertJournalAccess(actor, journalId);

    const rows = await this.prisma.userJournalAssignment.findMany({
      where: { journalId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            institution: true,
            country: true,
            isActive: true,
            accountStatus: true,
            emailVerified: true,
            isReviewerEligible: true,
            reviewerAvailable: true,
            userRoles: { include: { role: { select: { name: true, displayName: true } } } },
          },
        },
        role: { select: { name: true, displayName: true } },
      },
      orderBy: { assignedAt: 'desc' },
    });

    return {
      data: rows.map((r) => ({
        assignmentId: r.id,
        userId: r.userId,
        isActive: r.isActive,
        status: r.status,
        designation: r.designation,
        expertise: r.expertise,
        appointmentStart: r.appointmentStart?.toISOString() ?? null,
        appointmentEnd: r.appointmentEnd?.toISOString() ?? null,
        roleName: r.role?.name ?? r.user.userRoles[0]?.role.name ?? null,
        roleDisplayName: r.role?.displayName ?? null,
        permissionsOverride: r.permissionsOverride,
        assignedAt: r.assignedAt.toISOString(),
        user: {
          ...r.user,
          roles: r.user.userRoles.map((ur) => ur.role.name),
        },
      })),
    };
  }

  @Patch('journals/:journalId/members/:userId')
  async updateJournalMember(
    @Param('journalId') journalId: string,
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(updateBoardMemberSchema))
    body: {
      isActive?: boolean;
      status?: 'ACTIVE' | 'SUSPENDED' | 'ENDED';
      designation?: string | null;
      expertise?: string[];
      appointmentStart?: string | null;
      appointmentEnd?: string | null;
      permissionsOverride?: Record<string, boolean> | null;
    },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    if (!isGlobalAdmin(actor.roles) && !actor.roles.includes('CHIEF_EDITOR')) {
      throw new ForbiddenException('Only Super Admin or Chief Editor may configure journal team permissions.');
    }
    if (
      !isGlobalAdmin(actor.roles) &&
      (body.status !== undefined || body.isActive !== undefined || body.appointmentEnd !== undefined)
    ) {
      throw new ForbiddenException(
        'Only Super Administrators can suspend, reactivate, or end a team member term.',
      );
    }
    assertJournalAccess(actor, journalId);

    const updated = await this.prisma.userJournalAssignment.update({
      where: { userId_journalId: { userId, journalId } },
      data: {
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(body.status !== undefined
          ? { status: body.status, isActive: body.status === 'ACTIVE' }
          : {}),
        ...(body.designation !== undefined ? { designation: body.designation } : {}),
        ...(body.expertise !== undefined ? { expertise: body.expertise } : {}),
        ...(body.appointmentStart !== undefined
          ? { appointmentStart: body.appointmentStart ? new Date(body.appointmentStart) : null }
          : {}),
        ...(body.appointmentEnd !== undefined
          ? { appointmentEnd: body.appointmentEnd ? new Date(body.appointmentEnd) : null }
          : {}),
        ...(body.permissionsOverride !== undefined
          ? { permissionsOverride: body.permissionsOverride ?? undefined }
          : {}),
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'editorial.member_permissions_updated',
      resourceType: 'user_journal_assignment',
      resourceId: updated.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { journalId, targetUserId: userId, updatedFields: Object.keys(body) },
    });

    return { updated: true };
  }

  @Get('journals/:journalId/operational-profile')
  async getOperationalProfile(
    @Param('journalId') journalId: string,
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    assertJournalAccess(actor, journalId);
    if (!isGlobalAdmin(actor.roles) && !actor.roles.includes('CHIEF_EDITOR')) {
      const hasTask = await this.prisma.editorialTask.findFirst({
        where: {
          journalId,
          assignedToId: actor.id,
          taskType: 'JOURNAL_INFO',
          status: { in: ['TODO', 'IN_PROGRESS'] },
        },
        select: { id: true },
      });
      if (!hasTask) {
        throw new ForbiddenException('Only Chief Editor, Super Admin, or an assignee with a Journal Info task may access this profile.');
      }
    }
    const j = await this.prisma.journal.findFirst({
      where: { id: journalId, deletedAt: null },
      select: {
        id: true,
        name: true,
        acronym: true,
        issnPrint: true,
        issnOnline: true,
        status: true,
        shortDescription: true,
        fullDescription: true,
        aims: true,
        scope: true,
        keywords: true,
        subjectCategories: true,
        editorialEmail: true,
        contactInfo: true,
        submissionInstructions: true,
        submissionNotice: true,
      },
    });
    if (!j) throw new NotFoundException('Journal not found.');
    return j;
  }

  @Patch('journals/:journalId/operational-profile')
  async updateOperationalProfile(
    @Param('journalId') journalId: string,
    @Body(new ZodValidationPipe(operationalJournalProfileSchema))
    body: z.infer<typeof operationalJournalProfileSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalAccess(actor, journalId);
    if (!isGlobalAdmin(actor.roles) && !actor.roles.includes('CHIEF_EDITOR')) {
      const hasTask = await this.prisma.editorialTask.findFirst({
        where: {
          journalId,
          assignedToId: actor.id,
          taskType: 'JOURNAL_INFO',
          status: { in: ['TODO', 'IN_PROGRESS'] },
        },
        select: { id: true },
      });
      if (!hasTask) {
        throw new ForbiddenException('Only Chief Editor, Super Admin, or an assignee with a Journal Info task may edit this profile.');
      }
    }
    const updated = await this.prisma.journal.update({
      where: { id: journalId },
      data: body,
      select: { id: true, updatedAt: true },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'journal.operational_profile_updated',
      resourceType: 'journal',
      resourceId: journalId,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { updatedFields: Object.keys(body) },
    });
    return { updated: true, updatedAt: updated.updatedAt.toISOString() };
  }
}

// =========================================================
// MANUSCRIPTS & WORKFLOW ENGINE
// =========================================================

@Controller('editorial/manuscripts')
export class ManuscriptsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly mailer: MailerService,
    private readonly storage: StorageService,
  ) {}

  private async nextManuscriptNumber(acronym: string): Promise<string> {
    const year = new Date().getFullYear();
    const prefix = `${acronym.toUpperCase()}-${year}-`;
    const count = await this.prisma.manuscript.count({
      where: { manuscriptNumber: { startsWith: prefix } },
    });
    return `${prefix}${String(count + 1).padStart(4, '0')}`;
  }

  private assertCanReadManuscript(
    actor: RequestAdminContext,
    m: { journalId: string; authorId: string; assignedEditorId: string | null },
  ): 'GLOBAL' | 'CHIEF' | 'EDITOR' | 'BOARD' | 'AUTHOR' {
    if (isGlobalAdmin(actor.roles)) return 'GLOBAL';
    if (actor.roles.includes('CHIEF_EDITOR') && (actor.assignedJournalIds ?? []).includes(m.journalId)) {
      return 'CHIEF';
    }
    if (
      actor.roles.some((r) => ['EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'].includes(r)) &&
      (actor.assignedJournalIds ?? []).includes(m.journalId)
    ) {
      return 'EDITOR';
    }
    if (
      actor.roles.includes('EDITORIAL_BOARD') &&
      (actor.assignedJournalIds ?? []).includes(m.journalId)
    ) {
      return 'BOARD';
    }
    if (m.authorId === actor.id) return 'AUTHOR';
    throw new ForbiddenException('You are not authorized to view this manuscript.');
  }

  @Get()
  async list(
    @CurrentAdmin() actor: RequestAdminContext,
    @Query('scope') scope?: string,
    @Query('journalId') journalId?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    // Reviewers are strictly blocked from browsing the manuscript list!
    if (
      scope !== 'mine' &&
      !hasEditorialStaffRole(actor.roles)
    ) {
      throw new ForbiddenException('Reviewers cannot browse journal manuscripts. Use Assigned Reviews instead.');
    }

    const where: Record<string, unknown> = {};
    if (scope === 'mine') {
      where.authorId = actor.id;
    } else if (isGlobalAdmin(actor.roles)) {
      if (journalId) where.journalId = journalId;
    } else {
      const assigned = actor.assignedJournalIds ?? [];
      if (journalId) {
        if (!assigned.includes(journalId)) {
          throw new ForbiddenException('You are not assigned to this journal.');
        }
        where.journalId = journalId;
      } else {
        where.journalId = { in: assigned };
      }

      // Level 3 strict delegation: Editorial Board members see ONLY assigned manuscripts unless granted canViewAllManuscripts!
      const isChiefOrEditor = actor.roles.some((r) =>
        ['CHIEF_EDITOR', 'EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'].includes(r),
      );
      if (!isChiefOrEditor && actor.roles.includes('EDITORIAL_BOARD')) {
        const memberships = await this.prisma.userJournalAssignment.findMany({
          where: { userId: actor.id, isActive: true, journalId: { in: assigned } },
          select: { journalId: true, permissionsOverride: true },
        });
        const fullViewJournalIds = memberships
          .filter((mem) =>
            resolveEditorialDelegations(
              actor.roles,
              mem.permissionsOverride as Record<string, unknown> | null,
            ).canViewAllManuscripts,
          )
          .map((mem) => mem.journalId);
        if (journalId && !fullViewJournalIds.includes(journalId)) {
          where.assignedEditorId = actor.id;
        } else if (!journalId) {
          where.OR = [
            { assignedEditorId: actor.id },
            ...(fullViewJournalIds.length > 0 ? [{ journalId: { in: fullViewJournalIds } }] : []),
          ];
        }
      }
    }

    if (status) where.status = status;
    if (q && q.trim()) {
      where.OR = [
        { title: { contains: q.trim(), mode: 'insensitive' } },
        { manuscriptNumber: { contains: q.trim(), mode: 'insensitive' } },
      ];
    }

    const list = await this.prisma.manuscript.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: 100,
      include: {
        journal: { select: { id: true, name: true, acronym: true, slug: true } },
        author: { select: { id: true, fullName: true, email: true, institution: true } },
        assignedEditor: { select: { id: true, fullName: true, email: true } },
        assignments: { select: { id: true, status: true, deadline: true } },
      },
    });

    return {
      data: list.map((m) => ({
        id: m.id,
        manuscriptNumber: m.manuscriptNumber,
        journal: m.journal,
        title: m.title,
        articleType: m.articleType,
        subjectArea: m.subjectArea,
        status: m.status,
        reviewModel: m.reviewModel,
        currentVersion: m.currentVersion,
        author: m.author,
        assignedEditor: m.assignedEditor,
        reviewerCount: m.assignments.length,
        submittedReviews: m.assignments.filter((a) => a.status === 'SUBMITTED').length,
        submittedAt: m.submittedAt?.toISOString() ?? null,
        updatedAt: m.updatedAt.toISOString(),
      })),
    };
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(createManuscriptSchema))
    body: z.infer<typeof createManuscriptSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    if (!actor.roles.includes('AUTHOR') && !isGlobalAdmin(actor.roles)) {
      throw new ForbiddenException('Author role is required to submit a manuscript.');
    }

    const journal = await this.prisma.journal.findFirst({
      where: { id: body.journalId, deletedAt: null },
      select: { id: true, name: true, acronym: true, peerReviewModel: true },
    });
    if (!journal) throw new NotFoundException('Selected journal was not found.');

    const reviewModel = /single/i.test(journal.peerReviewModel || '')
      ? 'SINGLE_ANONYMOUS'
      : /open/i.test(journal.peerReviewModel || '')
        ? 'OPEN'
        : 'DOUBLE_ANONYMOUS';

    const manuscriptNumber = await this.nextManuscriptNumber(journal.acronym);
    const initialStatus: ManuscriptStatus = body.submitImmediately ? 'SUBMITTED' : 'DRAFT';

    const created = await this.prisma.$transaction(async (tx) => {
      const m = await tx.manuscript.create({
        data: {
          manuscriptNumber,
          journalId: journal.id,
          authorId: actor.id,
          title: body.title,
          abstract: body.abstract,
          keywords: body.keywords,
          articleType: body.articleType,
          subjectArea: body.subjectArea ?? null,
          reviewModel,
          status: initialStatus,
          coAuthors: body.coAuthors,
          coverLetter: body.coverLetter ?? null,
          conflictDeclaration: body.conflictDeclaration ?? null,
          currentVersion: 1,
          submittedAt: body.submitImmediately ? new Date() : null,
        },
      });
      await tx.manuscriptVersion.create({
        data: {
          manuscriptId: m.id,
          versionNumber: 1,
          mediaFileId: body.mediaFileId ?? null,
          uploadedById: actor.id,
        },
      });
      await tx.manuscriptStatusHistory.create({
        data: {
          manuscriptId: m.id,
          fromStatus: null,
          toStatus: initialStatus,
          changedById: actor.id,
          note: body.submitImmediately ? 'Initial manuscript submission' : 'Saved as draft',
        },
      });
      return m;
    });

    if (body.submitImmediately) {
      void this.mailer
        .sendManuscriptSubmitted(actor.email, {
          authorName: actor.fullName,
          journalName: journal.name,
          manuscriptNumber,
          title: body.title,
          portalUrl: `${portalBaseUrl(this.config)}/manuscripts/${created.id}`,
          journalId: journal.id,
        })
        .catch(() => undefined);
    }

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'manuscript.created',
      resourceType: 'manuscript',
      resourceId: created.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { manuscriptNumber, journalId: journal.id, status: initialStatus },
    });

    return {
      id: created.id,
      manuscriptNumber,
      status: created.status,
    };
  }

  @Get(':id')
  async detail(@Param('id') id: string, @CurrentAdmin() actor: RequestAdminContext) {
    const m = await this.prisma.manuscript.findUnique({
      where: { id },
      include: {
        journal: { select: { id: true, name: true, acronym: true, slug: true } },
        author: { select: { id: true, fullName: true, email: true, institution: true, country: true, orcid: true } },
        assignedEditor: { select: { id: true, fullName: true, email: true } },
        versions: { orderBy: { versionNumber: 'desc' } },
        statusHistory: {
          orderBy: { createdAt: 'desc' },
          include: { changedBy: { select: { fullName: true } } },
        },
        assignments: {
          orderBy: { invitedAt: 'desc' },
          include: {
            reviewer: { select: { id: true, fullName: true, email: true, institution: true, country: true } },
            reviewReport: true,
          },
        },
        recommendations: {
          orderBy: { createdAt: 'desc' },
          include: { author: { select: { fullName: true } } },
        },
        decisions: {
          orderBy: { createdAt: 'desc' },
          include: { decidedBy: { select: { fullName: true } } },
        },
      },
    });
    if (!m) throw new NotFoundException('Manuscript not found.');

    const accessLevel = this.assertCanReadManuscript(actor, m);
    const isAuthorView = accessLevel === 'AUTHOR';

    // Load granular delegations for this journal if user is board/editor
    let delegations: EditorialDelegations | null = null;
    if (!isAuthorView) {
      const membership = await this.prisma.userJournalAssignment.findUnique({
        where: { userId_journalId: { userId: actor.id, journalId: m.journalId } },
        select: { permissionsOverride: true, isActive: true },
      });
      delegations = resolveEditorialDelegations(
        actor.roles,
        membership?.permissionsOverride as Record<string, unknown> | null,
      );
      // Board member without canViewAllManuscripts can only view assigned manuscripts!
      if (accessLevel === 'BOARD' && !delegations.canViewAllManuscripts && m.assignedEditorId !== actor.id) {
        throw new ForbiddenException('This manuscript is not assigned to you.');
      }
    }

    // Hide confidential editorial discussions & reviewer identities from authors!
    const latestDecision = m.decisions[0];
    const reviewsReleasedToAuthor = Boolean(latestDecision?.releaseReviewsToAuthor);

    return {
      accessLevel,
      capabilities: delegations,
      id: m.id,
      manuscriptNumber: m.manuscriptNumber,
      journal: m.journal,
      title: m.title,
      abstract: m.abstract,
      keywords: m.keywords,
      articleType: m.articleType,
      subjectArea: m.subjectArea,
      reviewModel: m.reviewModel,
      status: m.status,
      coAuthors: m.coAuthors,
      coverLetter: m.coverLetter,
      conflictDeclaration: m.conflictDeclaration,
      currentVersion: m.currentVersion,
      decisionSummary: m.decisionSummary,
      decisionIssuedAt: m.decisionIssuedAt?.toISOString() ?? null,
      revisionDeadline: m.revisionDeadline?.toISOString() ?? null,
      submittedAt: m.submittedAt?.toISOString() ?? null,
      createdAt: m.createdAt.toISOString(),
      updatedAt: m.updatedAt.toISOString(),
      author: m.author,
      assignedEditor: isAuthorView ? null : m.assignedEditor,
      versions: m.versions.map((v) => ({
        id: v.id,
        versionNumber: v.versionNumber,
        mediaFileId: v.mediaFileId,
        authorResponse: v.authorResponse,
        createdAt: v.createdAt.toISOString(),
      })),
      statusHistory: m.statusHistory.map((h) => ({
        id: h.id,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        note: h.note,
        changedBy: isAuthorView ? 'Editorial Office' : h.changedBy?.fullName ?? 'System',
        createdAt: h.createdAt.toISOString(),
      })),
      assignments: isAuthorView
        ? reviewsReleasedToAuthor
          ? m.assignments
              .filter((a) => a.reviewReport && !a.reviewReport.isDraft)
              .map((a, idx) => ({
                id: a.id,
                reviewerLabel: `Reviewer ${idx + 1}`,
                status: a.status,
                report: {
                  recommendation: a.reviewReport!.recommendation,
                  commentsToAuthor: a.reviewReport!.commentsToAuthor,
                  submittedAt: a.reviewReport!.submittedAt?.toISOString() ?? null,
                },
              }))
          : []
        : m.assignments.map((a) => ({
            id: a.id,
            status: a.status,
            deadline: a.deadline.toISOString(),
            coiDeclared: a.coiDeclared,
            coiNotes: a.coiNotes,
            declineReason: a.declineReason,
            extensionRequestedDays: a.extensionRequestedDays,
            invitedAt: a.invitedAt.toISOString(),
            respondedAt: a.respondedAt?.toISOString() ?? null,
            submittedAt: a.submittedAt?.toISOString() ?? null,
            reviewer: a.reviewer,
            report: a.reviewReport
              ? {
                  id: a.reviewReport.id,
                  isDraft: a.reviewReport.isDraft,
                  recommendation: a.reviewReport.recommendation,
                  commentsToAuthor: a.reviewReport.commentsToAuthor,
                  confidentialCommentsToEditor: a.reviewReport.confidentialCommentsToEditor,
                  submittedAt: a.reviewReport.submittedAt?.toISOString() ?? null,
                }
              : null,
          })),
      recommendations: isAuthorView
        ? []
        : m.recommendations.map((r) => ({
            id: r.id,
            roleName: r.roleName,
            recommendation: r.recommendation,
            notes: r.notes,
            authorName: r.author.fullName,
            createdAt: r.createdAt.toISOString(),
          })),
      decisions: m.decisions.map((d) => ({
        id: d.id,
        decision: d.decision,
        decisionLetter: d.decisionLetter,
        revisionDeadline: d.revisionDeadline?.toISOString() ?? null,
        releaseReviewsToAuthor: d.releaseReviewsToAuthor,
        decidedBy: isAuthorView ? 'Editorial Office' : d.decidedBy.fullName,
        createdAt: d.createdAt.toISOString(),
      })),
    };
  }

  @Post(':id/transition')
  @HttpCode(HttpStatus.OK)
  async transition(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(transitionSchema)) body: { toStatus: ManuscriptStatus; note?: string },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const m = await this.prisma.manuscript.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Manuscript not found.');
    this.assertCanReadManuscript(actor, m);

    const check = canTransitionManuscript(m.status, body.toStatus, actor.roles);
    if (!check.allowed) throw new ForbiddenException(check.reason || 'Transition denied.');

    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.manuscript.update({
        where: { id },
        data: {
          status: body.toStatus,
          ...(body.toStatus === 'SUBMITTED' ? { submittedAt: new Date() } : {}),
          ...(body.toStatus === 'WITHDRAWN' ? { withdrawnAt: new Date() } : {}),
        },
      });
      await tx.manuscriptStatusHistory.create({
        data: {
          manuscriptId: id,
          fromStatus: m.status,
          toStatus: body.toStatus,
          changedById: actor.id,
          note: body.note ?? null,
        },
      });
      return next;
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'manuscript.status_changed',
      resourceType: 'manuscript',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { from: m.status, to: body.toStatus },
    });

    return { id: updated.id, status: updated.status };
  }

  @Post(':id/assign-editor')
  @HttpCode(HttpStatus.OK)
  async assignEditor(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(assignEditorSchema)) body: { editorId: string; note?: string },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    if (!isGlobalAdmin(actor.roles) && !actor.roles.includes('CHIEF_EDITOR')) {
      throw new ForbiddenException('Only Chief Editor or Super Admin may assign editors.');
    }
    const m = await this.prisma.manuscript.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Manuscript not found.');
    assertJournalAccess(actor, m.journalId);

    const editor = await this.prisma.adminUser.findUnique({ where: { id: body.editorId } });
    if (!editor || !editor.isActive) throw new NotFoundException('Editor account not found or inactive.');

    await this.prisma.$transaction(async (tx) => {
      await tx.manuscript.update({
        where: { id },
        data: {
          assignedEditorId: editor.id,
          status: ['SUBMITTED', 'VALIDATION', 'INITIAL_SCREENING', 'AWAITING_EDITOR'].includes(m.status)
            ? 'EDITOR_ASSIGNED'
            : m.status,
        },
      });
      await tx.manuscriptStatusHistory.create({
        data: {
          manuscriptId: id,
          fromStatus: m.status,
          toStatus: ['SUBMITTED', 'VALIDATION', 'INITIAL_SCREENING', 'AWAITING_EDITOR'].includes(m.status)
            ? 'EDITOR_ASSIGNED'
            : m.status,
          changedById: actor.id,
          note: body.note || `Assigned editor: ${editor.fullName}`,
        },
      });
      await tx.inAppNotification.create({
        data: {
          userId: editor.id,
          journalId: m.journalId,
          title: `Manuscript Assigned: ${m.manuscriptNumber}`,
          message: `You have been assigned to handle "${m.title}".`,
          linkUrl: `/manuscripts/${m.id}`,
        },
      });
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'manuscript.editor_assigned',
      resourceType: 'manuscript',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { editorId: editor.id },
    });

    return { assigned: true, editorId: editor.id };
  }

  @Post(':id/revise')
  @HttpCode(HttpStatus.OK)
  async revise(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(reviseSchema)) body: { mediaFileId?: string | null; authorResponse: string },
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    const m = await this.prisma.manuscript.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Manuscript not found.');
    if (m.authorId !== actor.id) {
      throw new ForbiddenException('Only the submitting author may upload a revision.');
    }
    if (m.status !== 'REVISION_REQUESTED') {
      throw new BadRequestException('Revisions can only be uploaded when a revision is requested.');
    }

    const nextVersion = m.currentVersion + 1;
    await this.prisma.$transaction([
      this.prisma.manuscriptVersion.create({
        data: {
          manuscriptId: id,
          versionNumber: nextVersion,
          mediaFileId: body.mediaFileId ?? null,
          authorResponse: body.authorResponse,
          uploadedById: actor.id,
        },
      }),
      this.prisma.manuscript.update({
        where: { id },
        data: { currentVersion: nextVersion, status: 'REVISED_SUBMITTED' },
      }),
      this.prisma.manuscriptStatusHistory.create({
        data: {
          manuscriptId: id,
          fromStatus: m.status,
          toStatus: 'REVISED_SUBMITTED',
          changedById: actor.id,
          note: `Revised manuscript v${nextVersion} submitted`,
        },
      }),
    ]);

    return { versionNumber: nextVersion, status: 'REVISED_SUBMITTED' };
  }

  @Post(':id/recommendations')
  async addRecommendation(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(recommendationSchema))
    body: { recommendation: ReviewRecommendation; notes: string; isConfidential?: boolean },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const m = await this.prisma.manuscript.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Manuscript not found.');
    const level = this.assertCanReadManuscript(actor, m);
    if (level === 'AUTHOR') {
      throw new ForbiddenException('Authors cannot submit editorial recommendations.');
    }

    const rec = await this.prisma.editorialRecommendation.create({
      data: {
        manuscriptId: id,
        authorId: actor.id,
        roleName: actor.roles[0] || 'EDITOR',
        recommendation: body.recommendation,
        notes: body.notes,
        isConfidential: body.isConfidential ?? true,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'manuscript.recommendation_added',
      resourceType: 'manuscript',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { recommendation: body.recommendation },
    });

    return { id: rec.id };
  }

  @Post(':id/decisions')
  async issueDecision(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(decisionSchema))
    body: {
      decision: 'ACCEPTED' | 'REJECTED' | 'REVISION_REQUESTED';
      decisionLetter: string;
      revisionDeadlineDays?: number;
      releaseReviewsToAuthor?: boolean;
    },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const m = await this.prisma.manuscript.findUnique({
      where: { id },
      include: {
        journal: { select: { id: true, name: true } },
        author: { select: { id: true, email: true, fullName: true } },
      },
    });
    if (!m) throw new NotFoundException('Manuscript not found.');
    assertJournalAccess(actor, m.journalId);

    const membership = await this.prisma.userJournalAssignment.findUnique({
      where: { userId_journalId: { userId: actor.id, journalId: m.journalId } },
      select: { permissionsOverride: true },
    });
    const delegations = resolveEditorialDelegations(
      actor.roles,
      membership?.permissionsOverride as Record<string, unknown> | null,
    );
    if (!delegations.canIssueFinalDecisions) {
      throw new ForbiddenException('Final editorial decisions require Chief Editor, Super Admin, or explicit delegated decision authority.');
    }

    const revisionDeadline =
      body.decision === 'REVISION_REQUESTED' && body.revisionDeadlineDays
        ? new Date(Date.now() + body.revisionDeadlineDays * 24 * 60 * 60 * 1000)
        : null;

    const decision = await this.prisma.$transaction(async (tx) => {
      const dec = await tx.editorialDecision.create({
        data: {
          manuscriptId: id,
          decidedById: actor.id,
          decision: body.decision,
          decisionLetter: body.decisionLetter,
          revisionDeadline,
          releaseReviewsToAuthor: Boolean(body.releaseReviewsToAuthor),
        },
      });
      await tx.manuscript.update({
        where: { id },
        data: {
          status: body.decision,
          decisionSummary: body.decisionLetter,
          decisionIssuedAt: new Date(),
          revisionDeadline,
          ...(body.decision === 'ACCEPTED' ? { acceptedAt: new Date() } : {}),
          ...(body.decision === 'REJECTED' ? { rejectedAt: new Date() } : {}),
        },
      });
      await tx.manuscriptStatusHistory.create({
        data: {
          manuscriptId: id,
          fromStatus: m.status,
          toStatus: body.decision,
          changedById: actor.id,
          note: `Decision issued: ${body.decision}`,
        },
      });
      await tx.inAppNotification.create({
        data: {
          userId: m.author.id,
          journalId: m.journalId,
          title: `Decision Issued: ${m.manuscriptNumber}`,
          message: `An editorial decision (${body.decision.replace(/_/g, ' ')}) is ready for "${m.title}".`,
          linkUrl: `/manuscripts/${m.id}`,
        },
      });
      return dec;
    });

    void this.mailer
      .sendEditorialDecision(m.author.email, {
        authorName: m.author.fullName,
        journalName: m.journal.name,
        manuscriptNumber: m.manuscriptNumber,
        decision: body.decision.replace(/_/g, ' '),
        portalUrl: `${portalBaseUrl(this.config)}/manuscripts/${m.id}`,
        journalId: m.journalId,
      })
      .catch(() => undefined);

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'manuscript.decision_issued',
      resourceType: 'manuscript',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { decision: body.decision },
    });

    return { id: decision.id, decision: body.decision };
  }

  /**
   * Authorized manuscript file download — NEVER publicly accessible!
   * Verifies journal/editorial access, author ownership, OR active reviewer assignment.
   */
  @Get(':id/files/:mediaId')
  async downloadManuscriptFile(
    @Param('id') id: string,
    @Param('mediaId') mediaId: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Res() res: Response,
  ) {
    const m = await this.prisma.manuscript.findUnique({
      where: { id },
      include: { versions: true, assignments: true },
    });
    if (!m) throw new NotFoundException('Manuscript not found.');

    const belongsToManuscript = m.versions.some(
      (v) => v.mediaFileId === mediaId || v.supplementaryIds.includes(mediaId),
    );
    if (!belongsToManuscript) throw new NotFoundException('File does not belong to this manuscript.');

    const isAssignedReviewer = m.assignments.some(
      (a) =>
        a.reviewerId === actor.id &&
        ['ACCEPTED', 'IN_PROGRESS', 'SUBMITTED'].includes(a.status),
    );
    if (!isAssignedReviewer) {
      this.assertCanReadManuscript(actor, m);
    }

    const media = await this.prisma.mediaFile.findUnique({ where: { id: mediaId } });
    if (!media || media.deletedAt) throw new NotFoundException('File not found.');

    const buf = await this.storage.readFileBuffer(
      media.storageKey,
      media.storageProvider === 's3' ? 's3' : 'local',
    );
    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(media.originalName)}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buf);
  }
}

// =========================================================
// REVIEWER ASSIGNMENT & ISOLATED REVIEWER WORKSPACE
// =========================================================

@Controller('editorial')
export class ReviewerController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly mailer: MailerService,
  ) {}

  @Get('reviewers/pool')
  async searchPool(
    @CurrentAdmin() actor: RequestAdminContext,
    @Query('journalId') journalId?: string,
    @Query('q') q?: string,
  ) {
    if (!hasEditorialStaffRole(actor.roles)) {
      throw new ForbiddenException('Only editorial personnel may search the reviewer pool.');
    }
    if (journalId) assertJournalAccess(actor, journalId);

    const where: Record<string, unknown> = {
      isActive: true,
      emailVerified: true,
      accountStatus: 'ACTIVE',
      OR: [
        { isReviewerEligible: true },
        { userRoles: { some: { role: { name: 'REVIEWER' } } } },
      ],
    };
    if (q && q.trim()) {
      where.AND = [
        {
          OR: [
            { fullName: { contains: q.trim(), mode: 'insensitive' } },
            { institution: { contains: q.trim(), mode: 'insensitive' } },
            { country: { contains: q.trim(), mode: 'insensitive' } },
            { researchInterests: { has: q.trim() } },
          ],
        },
      ];
    }

    const reviewers = await this.prisma.adminUser.findMany({
      where,
      take: 60,
      select: {
        id: true,
        fullName: true,
        email: true,
        institution: true,
        country: true,
        researchInterests: true,
        subjectAreas: true,
        orcid: true,
        reviewerAvailable: true,
        maxActiveReviews: true,
        reviewerAssignments: {
          where: { status: { in: ['INVITED', 'ACCEPTED', 'IN_PROGRESS'] } },
          select: { id: true },
        },
      },
    });

    return {
      data: reviewers.map((r) => ({
        id: r.id,
        fullName: r.fullName,
        email: r.email,
        institution: r.institution,
        country: r.country,
        researchInterests: r.researchInterests,
        subjectAreas: r.subjectAreas,
        orcid: r.orcid,
        reviewerAvailable: r.reviewerAvailable,
        activeWorkload: r.reviewerAssignments.length,
        maxActiveReviews: r.maxActiveReviews,
      })),
    };
  }

  @Post('manuscripts/:id/reviewers')
  async inviteReviewer(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(inviteReviewerSchema))
    body: { reviewerId: string; deadlineDays: number },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    if (!hasEditorialStaffRole(actor.roles)) {
      throw new ForbiddenException('Editorial authorization required to invite reviewers.');
    }
    const m = await this.prisma.manuscript.findUnique({
      where: { id },
      include: { journal: { select: { id: true, name: true } } },
    });
    if (!m) throw new NotFoundException('Manuscript not found.');
    assertJournalAccess(actor, m.journalId);

    const membership = await this.prisma.userJournalAssignment.findUnique({
      where: { userId_journalId: { userId: actor.id, journalId: m.journalId } },
      select: { permissionsOverride: true },
    });
    const delegations = resolveEditorialDelegations(
      actor.roles,
      membership?.permissionsOverride as Record<string, unknown> | null,
    );
    if (!delegations.canInviteReviewers) {
      throw new ForbiddenException('You have not been delegated permission to invite reviewers for this journal.');
    }

    if (m.authorId === body.reviewerId) {
      throw new BadRequestException('Conflict of interest: the manuscript author cannot be invited as a reviewer.');
    }

    const reviewer = await this.prisma.adminUser.findUnique({ where: { id: body.reviewerId } });
    if (!reviewer || !reviewer.isActive) throw new NotFoundException('Reviewer not found or inactive.');

    const existing = await this.prisma.reviewerAssignment.findUnique({
      where: { manuscriptId_reviewerId: { manuscriptId: m.id, reviewerId: reviewer.id } },
    });
    if (existing) throw new ConflictException('This reviewer has already been invited for this manuscript.');

    const deadline = new Date(Date.now() + body.deadlineDays * 24 * 60 * 60 * 1000);
    const invToken = generateOpaqueToken(24);

    const assignment = await this.prisma.$transaction(async (tx) => {
      const a = await tx.reviewerAssignment.create({
        data: {
          manuscriptId: m.id,
          journalId: m.journalId,
          reviewerId: reviewer.id,
          invitedById: actor.id,
          status: 'INVITED',
          invitationTokenHash: sha256Hex(invToken),
          deadline,
        },
      });
      if (['EDITOR_ASSIGNED', 'REVIEWER_SELECTION'].includes(m.status)) {
        await tx.manuscript.update({ where: { id: m.id }, data: { status: 'REVIEWER_INVITED' } });
        await tx.manuscriptStatusHistory.create({
          data: {
            manuscriptId: m.id,
            fromStatus: m.status,
            toStatus: 'REVIEWER_INVITED',
            changedById: actor.id,
            note: 'Reviewer invitation sent',
          },
        });
      }
      await tx.inAppNotification.create({
        data: {
          userId: reviewer.id,
          journalId: m.journalId,
          title: `Review Invitation: ${m.manuscriptNumber}`,
          message: `You are invited to review a manuscript for ${m.journal.name}.`,
          linkUrl: '/reviewer',
        },
      });
      return a;
    });

    const delivery = await this.mailer.sendReviewerInvitation(reviewer.email, {
      reviewerName: reviewer.fullName,
      journalName: m.journal.name,
      manuscriptNumber: m.manuscriptNumber,
      deadlineDate: deadline.toISOString().slice(0, 10),
      portalUrl: `${portalBaseUrl(this.config)}/reviewer`,
      journalId: m.journalId,
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'reviewer.invited',
      resourceType: 'reviewer_assignment',
      resourceId: assignment.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { manuscriptId: m.id, reviewerId: reviewer.id, emailSent: delivery.sent },
    });

    return {
      id: assignment.id,
      status: assignment.status,
      deadline: deadline.toISOString(),
      emailSent: delivery.sent,
    };
  }

  /**
   * Invites a NEW (or existing) reviewer by email bound specifically to this manuscript.
   * Existing accounts never get duplicated; new accounts activate via /invitations/accept.
   */
  @Post('manuscripts/:id/reviewers/invite-by-email')
  async inviteReviewerByEmail(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(inviteReviewerByEmailSchema))
    body: { email: string; fullName: string; deadlineDays: number; message?: string | null },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    if (!hasEditorialStaffRole(actor.roles)) {
      throw new ForbiddenException('Editorial authorization required to invite reviewers.');
    }
    const m = await this.prisma.manuscript.findUnique({
      where: { id },
      include: { journal: { select: { id: true, name: true } } },
    });
    if (!m) throw new NotFoundException('Manuscript not found.');
    assertJournalAccess(actor, m.journalId);

    const membership = await this.prisma.userJournalAssignment.findUnique({
      where: { userId_journalId: { userId: actor.id, journalId: m.journalId } },
      select: { permissionsOverride: true },
    });
    const delegations = resolveEditorialDelegations(
      actor.roles,
      membership?.permissionsOverride as Record<string, unknown> | null,
    );
    if (!delegations.canInviteReviewers) {
      throw new ForbiddenException('You have not been delegated permission to invite reviewers for this journal.');
    }

    const email = body.email.trim().toLowerCase();
    const existingUser = await this.prisma.adminUser.findUnique({ where: { email } });
    if (existingUser) {
      // Reuse existing account — zero duplicate accounts!
      return this.inviteReviewer(
        id,
        { reviewerId: existingUser.id, deadlineDays: body.deadlineDays },
        actor,
        req,
      );
    }

    const existingPending = await this.prisma.userInvitation.findFirst({
      where: {
        email,
        roleName: 'REVIEWER',
        manuscriptId: m.id,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    if (existingPending) {
      throw new ConflictException('An active pending review invitation already exists for this email and manuscript.');
    }

    const rawToken = generateOpaqueToken(32);
    const expiryDays = Math.min(30, Math.max(7, body.deadlineDays));
    const expiresAt = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000);

    const inv = await this.prisma.userInvitation.create({
      data: {
        email,
        fullName: body.fullName.trim(),
        roleName: 'REVIEWER',
        journalId: m.journalId,
        manuscriptId: m.id,
        deadlineDays: body.deadlineDays,
        tokenHash: sha256Hex(rawToken),
        invitedById: actor.id,
        message: body.message ?? null,
        expiresAt,
      },
    });

    const acceptUrl = `${portalBaseUrl(this.config)}/invitations/accept?token=${encodeURIComponent(rawToken)}`;
    const delivery = await this.mailer.sendEditorialInvitation(email, {
      userName: body.fullName.trim(),
      roleLabel: `Peer Reviewer (${m.manuscriptNumber})`,
      journalName: m.journal.name,
      acceptUrl,
      expiryDays,
      message: body.message,
      journalId: m.journalId,
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'reviewer.invited_by_email',
      resourceType: 'user_invitation',
      resourceId: inv.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { manuscriptId: m.id, email, emailSent: delivery.sent },
    });

    return {
      invitationId: inv.id,
      status: 'INVITED_NEW_USER',
      email,
      emailSent: delivery.sent,
    };
  }

  @Post('reviewer/assignments/:id/remind')
  @HttpCode(HttpStatus.OK)
  async remindReviewer(@Param('id') id: string, @CurrentAdmin() actor: RequestAdminContext) {
    if (!hasEditorialStaffRole(actor.roles)) {
      throw new ForbiddenException('Editorial authorization required.');
    }
    const a = await this.prisma.reviewerAssignment.findUnique({
      where: { id },
      include: {
        manuscript: { select: { manuscriptNumber: true } },
        journal: { select: { id: true, name: true } },
        reviewer: { select: { email: true, fullName: true } },
      },
    });
    if (!a) throw new NotFoundException('Assignment not found.');
    assertJournalAccess(actor, a.journalId);

    const delivery = await this.mailer.sendReviewerReminder(a.reviewer.email, {
      reviewerName: a.reviewer.fullName,
      journalName: a.journal.name,
      manuscriptNumber: a.manuscript.manuscriptNumber,
      deadlineDate: a.deadline.toISOString().slice(0, 10),
      portalUrl: `${portalBaseUrl(this.config)}/reviewer`,
      journalId: a.journalId,
    });

    await this.prisma.reviewerAssignment.update({
      where: { id },
      data: { reminderSentAt: new Date() },
    });

    return { sent: delivery.sent };
  }

  // --- STRICTLY ISOLATED REVIEWER ENDPOINTS (current reviewer ONLY!) ---

  @Get('reviewer/assignments')
  async myAssignments(@CurrentAdmin() actor: RequestAdminContext) {
    const list = await this.prisma.reviewerAssignment.findMany({
      where: { reviewerId: actor.id },
      orderBy: { invitedAt: 'desc' },
      include: {
        journal: { select: { id: true, name: true, acronym: true } },
        manuscript: {
          select: {
            id: true,
            manuscriptNumber: true,
            title: true,
            abstract: true,
            keywords: true,
            articleType: true,
            reviewModel: true,
            subjectArea: true,
            currentVersion: true,
            versions: { orderBy: { versionNumber: 'desc' }, take: 1, select: { mediaFileId: true, versionNumber: true } },
          },
        },
        reviewReport: true,
      },
    });

    const now = Date.now();
    return {
      data: list.map((a) => ({
        id: a.id,
        status: a.status === 'ACCEPTED' && a.deadline.getTime() < now ? 'OVERDUE' : a.status,
        deadline: a.deadline.toISOString(),
        coiDeclared: a.coiDeclared,
        invitedAt: a.invitedAt.toISOString(),
        respondedAt: a.respondedAt?.toISOString() ?? null,
        submittedAt: a.submittedAt?.toISOString() ?? null,
        extensionRequestedDays: a.extensionRequestedDays,
        journal: a.journal,
        // Strictly anonymized under DOUBLE_ANONYMOUS — no author field even selected!
        manuscript: anonymizeManuscriptForReviewer({
          id: a.manuscript.id,
          manuscriptNumber: a.manuscript.manuscriptNumber,
          title: a.manuscript.title,
          abstract: ['ACCEPTED', 'IN_PROGRESS', 'SUBMITTED'].includes(a.status) ? a.manuscript.abstract : a.manuscript.abstract.slice(0, 320),
          keywords: a.manuscript.keywords,
          articleType: a.manuscript.articleType,
          reviewModel: a.manuscript.reviewModel,
          subjectArea: a.manuscript.subjectArea,
          currentVersion: a.manuscript.currentVersion,
          latestFileId: ['ACCEPTED', 'IN_PROGRESS', 'SUBMITTED'].includes(a.status)
            ? a.manuscript.versions[0]?.mediaFileId ?? null
            : null,
        }),
        reviewReport: a.reviewReport
          ? {
              recommendation: a.reviewReport.recommendation,
              commentsToAuthor: a.reviewReport.commentsToAuthor,
              confidentialCommentsToEditor: a.reviewReport.confidentialCommentsToEditor,
              questionnaire: a.reviewReport.questionnaire,
              isDraft: a.reviewReport.isDraft,
              submittedAt: a.reviewReport.submittedAt?.toISOString() ?? null,
            }
          : null,
      })),
    };
  }

  @Post('reviewer/assignments/:id/respond')
  @HttpCode(HttpStatus.OK)
  async respondAssignment(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(respondAssignmentSchema))
    body: { action: 'ACCEPT' | 'DECLINE' | 'RECUSE'; coiDeclared?: boolean; coiNotes?: string | null; declineReason?: string | null },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    // Strict ownership enforcement — Reviewer A cannot respond to Reviewer B's invitation!
    const a = await this.prisma.reviewerAssignment.findFirst({
      where: { id, reviewerId: actor.id },
      include: { manuscript: true },
    });
    if (!a) throw new NotFoundException('Review assignment not found.');
    if (!['INVITED', 'ACCEPTED', 'IN_PROGRESS'].includes(a.status)) {
      throw new BadRequestException(`Cannot respond to assignment in status ${a.status}.`);
    }

    const nextStatus =
      body.action === 'ACCEPT' ? 'ACCEPTED' : body.action === 'DECLINE' ? 'DECLINED' : 'RECUSED';

    await this.prisma.$transaction(async (tx) => {
      await tx.reviewerAssignment.update({
        where: { id: a.id },
        data: {
          status: nextStatus,
          coiDeclared: Boolean(body.coiDeclared),
          coiNotes: body.coiNotes ?? null,
          declineReason: body.declineReason ?? null,
          respondedAt: new Date(),
        },
      });
      if (nextStatus === 'ACCEPTED' && a.manuscript.status === 'REVIEWER_INVITED') {
        await tx.manuscript.update({ where: { id: a.manuscriptId }, data: { status: 'UNDER_REVIEW' } });
        await tx.manuscriptStatusHistory.create({
          data: {
            manuscriptId: a.manuscriptId,
            fromStatus: a.manuscript.status,
            toStatus: 'UNDER_REVIEW',
            changedById: actor.id,
            note: 'Reviewer accepted invitation',
          },
        });
      }
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: `reviewer.invitation_${nextStatus.toLowerCase()}`,
      resourceType: 'reviewer_assignment',
      resourceId: a.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });

    return { id: a.id, status: nextStatus };
  }

  @Post('reviewer/assignments/:id/review')
  @HttpCode(HttpStatus.OK)
  async submitReview(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(submitReviewSchema))
    body: z.infer<typeof submitReviewSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const a = await this.prisma.reviewerAssignment.findFirst({
      where: { id, reviewerId: actor.id },
      include: {
        manuscript: true,
        journal: { select: { id: true, name: true } },
      },
    });
    if (!a) throw new NotFoundException('Review assignment not found.');
    if (!['ACCEPTED', 'IN_PROGRESS', 'OVERDUE'].includes(a.status)) {
      throw new BadRequestException('You must accept this review invitation before submitting a report.');
    }

    const report = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.reviewReport.upsert({
        where: { assignmentId: a.id },
        create: {
          assignmentId: a.id,
          manuscriptId: a.manuscriptId,
          reviewerId: actor.id,
          recommendation: body.recommendation,
          commentsToAuthor: body.commentsToAuthor,
          confidentialCommentsToEditor: body.confidentialCommentsToEditor ?? null,
          questionnaire: body.questionnaire as object,
          isDraft: body.isDraft,
          submittedAt: body.isDraft ? null : new Date(),
        },
        update: {
          recommendation: body.recommendation,
          commentsToAuthor: body.commentsToAuthor,
          confidentialCommentsToEditor: body.confidentialCommentsToEditor ?? null,
          questionnaire: body.questionnaire as object,
          isDraft: body.isDraft,
          submittedAt: body.isDraft ? null : new Date(),
        },
      });
      await tx.reviewerAssignment.update({
        where: { id: a.id },
        data: {
          status: body.isDraft ? 'IN_PROGRESS' : 'SUBMITTED',
          ...(body.isDraft ? {} : { submittedAt: new Date() }),
        },
      });
      if (!body.isDraft && ['UNDER_REVIEW', 'REVIEWER_INVITED', 'RE_REVIEW'].includes(a.manuscript.status)) {
        await tx.manuscript.update({
          where: { id: a.manuscriptId },
          data: { status: 'REVIEWS_RECEIVED' },
        });
        await tx.manuscriptStatusHistory.create({
          data: {
            manuscriptId: a.manuscriptId,
            fromStatus: a.manuscript.status,
            toStatus: 'REVIEWS_RECEIVED',
            changedById: actor.id,
            note: 'Peer review report submitted',
          },
        });
      }
      return saved;
    });

    if (!body.isDraft) {
      void this.mailer
        .sendReviewSubmitted(actor.email, {
          reviewerName: actor.fullName,
          journalName: a.journal.name,
          manuscriptNumber: a.manuscript.manuscriptNumber,
          journalId: a.journalId,
        })
        .catch(() => undefined);
    }

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: body.isDraft ? 'reviewer.draft_saved' : 'reviewer.review_submitted',
      resourceType: 'review_report',
      resourceId: report.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { manuscriptId: a.manuscriptId, isDraft: body.isDraft },
    });

    return { id: report.id, isDraft: report.isDraft, status: body.isDraft ? 'IN_PROGRESS' : 'SUBMITTED' };
  }

  @Post('reviewer/assignments/:id/extension')
  @HttpCode(HttpStatus.OK)
  async requestExtension(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(extensionRequestSchema)) body: { days: number },
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    const a = await this.prisma.reviewerAssignment.findFirst({
      where: { id, reviewerId: actor.id },
    });
    if (!a) throw new NotFoundException('Review assignment not found.');
    await this.prisma.reviewerAssignment.update({
      where: { id: a.id },
      data: { extensionRequestedDays: body.days },
    });
    return { requested: true, days: body.days };
  }
}

// =========================================================
// OVERVIEW KPIs & EMAIL DELIVERY LOGS
// =========================================================

@Controller()
export class EditorialOverviewController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('editorial/overview')
  async overview(@CurrentAdmin() actor: RequestAdminContext, @Query('journalId') journalId?: string) {
    if (!hasEditorialStaffRole(actor.roles)) {
      throw new ForbiddenException('Editorial overview is restricted to authorized editorial and administrative staff.');
    }
    const global = isGlobalAdmin(actor.roles);
    const assigned = actor.assignedJournalIds ?? [];

    const scopeJournalIds = journalId
      ? (() => {
          assertJournalAccess(actor, journalId);
          return [journalId];
        })()
      : global
        ? undefined
        : assigned;

    const msWhere = scopeJournalIds ? { journalId: { in: scopeJournalIds } } : {};

    const [
      totalJournals,
      activeJournals,
      totalUsers,
      pendingInvitations,
      pendingActivations,
      totalManuscripts,
      underReview,
      decisionPending,
      myAuthorManuscripts,
      myReviewerInvites,
      myReviewerActive,
      myReviewerDone,
    ] = await Promise.all([
      global ? this.prisma.journal.count({ where: { deletedAt: null } }) : Promise.resolve(assigned.length),
      global ? this.prisma.journal.count({ where: { deletedAt: null, status: 'ACTIVE' } }) : Promise.resolve(assigned.length),
      global ? this.prisma.adminUser.count() : Promise.resolve(0),
      global ? this.prisma.userInvitation.count({ where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } } }) : Promise.resolve(0),
      global ? this.prisma.adminUser.count({ where: { accountStatus: { in: ['PENDING_VERIFICATION', 'PENDING_APPROVAL'] } } }) : Promise.resolve(0),
      hasEditorialStaffRole(actor.roles) ? this.prisma.manuscript.count({ where: msWhere }) : Promise.resolve(0),
      hasEditorialStaffRole(actor.roles) ? this.prisma.manuscript.count({ where: { ...msWhere, status: { in: ['UNDER_REVIEW', 'REVIEWER_INVITED', 'RE_REVIEW'] } } }) : Promise.resolve(0),
      hasEditorialStaffRole(actor.roles) ? this.prisma.manuscript.count({ where: { ...msWhere, status: { in: ['REVIEWS_RECEIVED', 'EDITORIAL_ASSESSMENT', 'DECISION_PENDING'] } } }) : Promise.resolve(0),
      this.prisma.manuscript.count({ where: { authorId: actor.id } }),
      this.prisma.reviewerAssignment.count({ where: { reviewerId: actor.id, status: 'INVITED' } }),
      this.prisma.reviewerAssignment.count({ where: { reviewerId: actor.id, status: { in: ['ACCEPTED', 'IN_PROGRESS'] } } }),
      this.prisma.reviewerAssignment.count({ where: { reviewerId: actor.id, status: 'SUBMITTED' } }),
    ]);

    return {
      totalJournals,
      activeJournals,
      totalUsers,
      pendingInvitations,
      pendingActivations,
      totalManuscripts,
      underReview,
      decisionPending,
      myAuthorManuscripts,
      myReviewerInvites,
      myReviewerActive,
      myReviewerDone,
    };
  }

  @Get('admin/email-logs')
  @RequirePermissions(PERMISSIONS.AUDIT_READ)
  async emailLogs(@Query('status') status?: string) {
    const where: Record<string, unknown> = {};
    if (status === 'SENT' || status === 'FAILED') where.status = status;
    const data = await this.prisma.emailDeliveryLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return {
      data: data.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() })),
    };
  }
}
