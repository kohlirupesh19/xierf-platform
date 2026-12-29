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
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { Prisma, type ManuscriptStatus, type ReviewRecommendation } from '@prisma/client';
import { z } from 'zod';
import { PERMISSIONS } from '@ijfma/shared-types';
import { createInvitationSchema, editorialDelegationsOverrideSchema } from '@ijfma/validation';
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
import { hasJournalRole, hasJournalTask } from '../auth/guards';
import { streamStoredFile } from '../storage/file-response';
import { SupervisoryService } from '../supervisory/supervisory.service';
import {
  CONFLICT_OF_INTEREST_MESSAGE,
  EDITORIAL_STAFF_ROLES,
  ManuscriptAccessService,
  REVIEWER_READABLE_STATUSES,
  changeManuscriptStatus,
  completeReviewRoundIfReady,
  editorialLevelOnJournal,
  effectiveRolesOnJournal,
  isManuscriptAuthor,
  workflowRolesFor,
} from './manuscript-access.service';
import {
  REVIEWER_INVITABLE_STATUSES,
  REVIEW_OPEN_STATUSES,
  anonymizeManuscriptForReviewer,
  canIssueDecision,
  canTransitionManuscript,
  isGlobalAdmin,
  resolveReviewModel,
  statusAfterReviewerInvited,
} from './workflow';

const MAX_MANUSCRIPT_BYTES = 25 * 1024 * 1024;
const REMINDER_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const CHIEF_INVITABLE_ROLES = ['MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD', 'REVIEWER'];
const CLOSED_STATUSES: ManuscriptStatus[] = ['DRAFT', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'PRODUCTION'];

/** Keeps reviewers discoverable across journals without handing out their addresses. */
function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, 1)}***@${domain}`;
}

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
  permissionsOverride: editorialDelegationsOverrideSchema.optional().nullable(),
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
    private readonly supervisory: SupervisoryService,
  ) {}

  @Get('invitations')
  async listInvitations(
    @CurrentAdmin() actor: RequestAdminContext,
    @Query('journalId') journalId?: string,
  ) {
    const chiefJournalIds = Object.keys(actor.journalRoles ?? {}).filter((id) =>
      hasJournalRole(actor, id, ['CHIEF_EDITOR']),
    );
    const allowed = journalId
      ? hasJournalRole(actor, journalId, ['CHIEF_EDITOR'])
      : isGlobalAdmin(actor.roles) || chiefJournalIds.length > 0;
    if (!allowed) {
      throw new ForbiddenException('Insufficient permissions to view invitations.');
    }
    const where: Prisma.UserInvitationWhereInput = journalId
      ? { journalId }
      : isGlobalAdmin(actor.roles)
        ? {}
        : { journalId: { in: chiefJournalIds } };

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
    if (!isGlobalAdmin(actor.roles)) {
      if (!body.journalId) {
        throw new BadRequestException('Journal ID is required for journal-level invitations.');
      }
      if (!hasJournalRole(actor, body.journalId, ['CHIEF_EDITOR'])) {
        throw new ForbiddenException('Only Super Admin or the Chief Editor of this journal may invite editorial staff.');
      }
      if (!CHIEF_INVITABLE_ROLES.includes(body.roleName)) {
        throw new ForbiddenException('Chief Editors may invite managing editors, editors, board members, and reviewers only.');
      }
    } else if (body.roleName === 'PUBLISHER_ADMIN' && !actor.roles.includes('SUPER_ADMIN')) {
      throw new ForbiddenException('Only a Super Administrator may invite a Publisher Administrator.');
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
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const inv = await this.prisma.userInvitation.findUnique({ where: { id } });
    if (!inv || inv.revokedAt || inv.acceptedAt) throw new NotFoundException('Pending invitation not found.');
    if (!isGlobalAdmin(actor.roles)) {
      if (!inv.journalId || !hasJournalRole(actor, inv.journalId, ['CHIEF_EDITOR'])) {
        throw new ForbiddenException('Only the Chief Editor of this journal may revoke its invitations.');
      }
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
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    if (!hasJournalRole(actor, journalId, EDITORIAL_STAFF_ROLES)) {
      throw new ForbiddenException('Editorial staff access required.');
    }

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
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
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
    if (!hasJournalRole(actor, journalId, ['CHIEF_EDITOR'])) {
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
    const target = await this.prisma.userJournalAssignment.findUnique({
      where: { userId_journalId: { userId, journalId } },
      select: { role: { select: { name: true } } },
    });
    if (!target) throw new NotFoundException('Team member not found on this journal.');
    if (!isGlobalAdmin(actor.roles) && ['CHIEF_EDITOR', 'JOURNAL_ADMIN'].includes(target.role?.name ?? '')) {
      throw new ForbiddenException('Only Super Administrators may change a Chief Editor or Journal Admin.');
    }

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
          ? { permissionsOverride: body.permissionsOverride ?? Prisma.DbNull }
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

  private assertProfileAccess(actor: RequestAdminContext, journalId: string): void {
    if (
      !hasJournalRole(actor, journalId, ['CHIEF_EDITOR']) &&
      !hasJournalTask(actor, journalId, ['JOURNAL_INFO'])
    ) {
      throw new ForbiddenException(
        'Only Chief Editor, Super Admin, or an assignee with a Journal Info task may use this profile.',
      );
    }
  }

  @Get('journals/:journalId/operational-profile')
  async getOperationalProfile(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    this.assertProfileAccess(actor, journalId);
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
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @Body(new ZodValidationPipe(operationalJournalProfileSchema))
    body: z.infer<typeof operationalJournalProfileSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    this.assertProfileAccess(actor, journalId);
    await this.supervisory.assertNotRestricted(actor, journalId, 'JOURNAL_PROFILE');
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
    private readonly access: ManuscriptAccessService,
  ) {}

  /** Runs inside the creating transaction; the advisory lock serialises numbering per journal and year. */
  private async nextManuscriptNumber(tx: Prisma.TransactionClient, acronym: string): Promise<string> {
    const prefix = `${acronym.toUpperCase()}-${new Date().getUTCFullYear()}-`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${prefix}))`;
    const rows = await tx.$queryRaw<Array<{ last: number | null }>>`
      SELECT MAX(CAST(SUBSTRING(manuscript_number FROM CHAR_LENGTH(${prefix}) + 1) AS INTEGER)) AS last
      FROM manuscripts
      WHERE starts_with(manuscript_number, ${prefix})
        AND SUBSTRING(manuscript_number FROM CHAR_LENGTH(${prefix}) + 1) ~ '^[0-9]{1,9}$'
    `;
    return `${prefix}${String((rows[0]?.last ?? 0) + 1).padStart(4, '0')}`;
  }

  private async assertJournalAcceptsSubmissions(journalId: string) {
    const journal = await this.prisma.journal.findFirst({
      where: { id: journalId, deletedAt: null },
      select: { id: true, name: true, acronym: true, peerReviewModel: true, status: true, submissionsEnabled: true },
    });
    if (!journal) throw new NotFoundException('Selected journal was not found.');
    if (journal.status !== 'ACTIVE' || !journal.submissionsEnabled) {
      throw new BadRequestException('This journal is not accepting submissions at the moment.');
    }
    return journal;
  }

  @Get()
  async list(
    @CurrentAdmin() actor: RequestAdminContext,
    @Query('scope') scope?: string,
    @Query('journalId') journalId?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    // Authorization and search are separate AND clauses, so a search can never widen what is visible.
    const authorization: Prisma.ManuscriptWhereInput =
      scope === 'mine' ? { authorId: actor.id } : await this.access.listFilter(actor, journalId);
    const filters: Prisma.ManuscriptWhereInput[] = [authorization];
    if (status) {
      const parsed = transitionSchema.shape.toStatus.safeParse(status);
      if (!parsed.success) throw new BadRequestException('Unknown manuscript status.');
      filters.push({ status: parsed.data });
    }
    if (q?.trim()) {
      const term = q.trim().slice(0, 200);
      filters.push({
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { manuscriptNumber: { contains: term, mode: 'insensitive' } },
        ],
      });
    }
    const where: Prisma.ManuscriptWhereInput = { AND: filters };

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
      data: list.map((m) => {
        // Authors must not learn who is handling or reviewing their own paper.
        const isOwnPaper = isManuscriptAuthor(actor, m);
        return {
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
          assignedEditor: isOwnPaper ? null : m.assignedEditor,
          reviewerCount: isOwnPaper ? 0 : m.assignments.length,
          submittedReviews: isOwnPaper ? 0 : m.assignments.filter((a) => a.status === 'SUBMITTED').length,
          submittedAt: m.submittedAt?.toISOString() ?? null,
          updatedAt: m.updatedAt.toISOString(),
        };
      }),
    };
  }

  private assertMaySubmit(actor: RequestAdminContext): void {
    if (!actor.roles.includes('AUTHOR') && !isGlobalAdmin(actor.roles)) {
      throw new ForbiddenException('Author role is required to submit a manuscript.');
    }
  }

  /** Manuscript PDFs are always private and are only served back through `:id/files/:mediaId`. */
  @Post('upload')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_MANUSCRIPT_BYTES, files: 1 } }))
  async uploadManuscriptFile(
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    this.assertMaySubmit(actor);
    if (!file?.buffer) throw new BadRequestException('No file uploaded');

    const stored = await this.storage.saveValidatedFile(file.buffer, 'PRIVATE', 'pdf');
    const media = await this.prisma.mediaFile.create({
      data: {
        ...stored,
        originalName: (file.originalname || 'manuscript.pdf').replace(/[^\w.\- ]/g, '_').slice(0, 180),
        visibility: 'PRIVATE',
        uploadedById: actor.id,
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'manuscript.file_uploaded',
      resourceType: 'media_file',
      resourceId: media.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { sizeBytes: media.sizeBytes },
    });
    return { id: media.id, originalName: media.originalName, mimeType: media.mimeType, sizeBytes: media.sizeBytes };
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(createManuscriptSchema))
    body: z.infer<typeof createManuscriptSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    this.assertMaySubmit(actor);
    const journal = await this.assertJournalAcceptsSubmissions(body.journalId);
    await this.access.assertAttachableManuscriptFile(body.mediaFileId, actor.id);
    const reviewModel = resolveReviewModel(journal.peerReviewModel);
    const initialStatus: ManuscriptStatus = body.submitImmediately ? 'SUBMITTED' : 'DRAFT';

    const created = await this.prisma.$transaction(async (tx) => {
      const manuscriptNumber = await this.nextManuscriptNumber(tx, journal.acronym);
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

    const { manuscriptNumber } = created;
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
  async detail(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() actor: RequestAdminContext) {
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

    const { level: accessLevel, delegations } = await this.access.resolve(actor, m);
    const isAuthorView = accessLevel === 'AUTHOR';
    const canViewReports = Boolean(delegations?.canViewReviewReports);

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
        // Staff notes can name the handling editor or discuss reviewers.
        note: isAuthorView && h.changedById !== actor.id ? null : h.note,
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
            // Reports stay with the reviewer until they are submitted.
            report: a.reviewReport && !a.reviewReport.isDraft && canViewReports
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
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(transitionSchema)) body: { toStatus: ManuscriptStatus; note?: string },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const m = await this.prisma.manuscript.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Manuscript not found.');
    const access = await this.access.resolve(actor, m);
    const check = canTransitionManuscript(m.status, body.toStatus, workflowRolesFor(access));
    if (!check.allowed) throw new ForbiddenException(check.reason || 'Transition denied.');

    if (body.toStatus === 'SUBMITTED') await this.assertJournalAcceptsSubmissions(m.journalId);

    const now = new Date();
    const timestamps: Partial<Record<ManuscriptStatus, Prisma.ManuscriptUpdateManyMutationInput>> = {
      SUBMITTED: { submittedAt: now },
      WITHDRAWN: { withdrawnAt: now },
      ACCEPTED: { acceptedAt: now },
      REJECTED: { rejectedAt: now },
    };
    await this.prisma.$transaction((tx) =>
      changeManuscriptStatus(tx, {
        manuscriptId: id,
        from: m.status,
        to: body.toStatus,
        changedById: actor.id,
        note: body.note ?? null,
        data: timestamps[body.toStatus],
      }),
    );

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

    return { id, status: body.toStatus };
  }

  /** The handling editor must be active editorial staff on this journal, and neither author nor reviewer. */
  private async findAssignableEditor(
    editorId: string,
    m: { id: string; journalId: string; authorId: string; coAuthors: unknown },
  ) {
    const now = new Date();
    const membership = await this.prisma.userJournalAssignment.findFirst({
      where: {
        userId: editorId,
        journalId: m.journalId,
        isActive: true,
        status: 'ACTIVE',
        role: { name: { in: EDITORIAL_STAFF_ROLES } },
        user: { isActive: true, accountStatus: 'ACTIVE' },
        AND: [
          { OR: [{ appointmentStart: null }, { appointmentStart: { lte: now } }] },
          { OR: [{ appointmentEnd: null }, { appointmentEnd: { gt: now } }] },
        ],
      },
      select: { user: { select: { id: true, fullName: true, email: true, orcid: true } } },
    });
    if (!membership) throw new BadRequestException('Select an active editor or board member of this journal.');
    if (isManuscriptAuthor(membership.user, m)) {
      throw new BadRequestException('Conflict of interest: an author of this manuscript cannot be its editor.');
    }
    const reviewing = await this.prisma.reviewerAssignment.count({
      where: { manuscriptId: m.id, reviewerId: editorId, status: { in: REVIEWER_READABLE_STATUSES } },
    });
    if (reviewing > 0) {
      throw new BadRequestException('A reviewer of this manuscript cannot also be its editor.');
    }
    return membership.user;
  }

  @Post(':id/assign-editor')
  @HttpCode(HttpStatus.OK)
  async assignEditor(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(assignEditorSchema)) body: { editorId: string; note?: string },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const m = await this.prisma.manuscript.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Manuscript not found.');
    const { level } = await this.access.resolveEditorial(actor, m);
    if (level !== 'GLOBAL' && level !== 'CHIEF') {
      throw new ForbiddenException('Only Chief Editor or Super Admin may assign editors.');
    }
    if (CLOSED_STATUSES.includes(m.status)) {
      throw new BadRequestException('An editor can only be assigned while the manuscript is in progress.');
    }
    const editor = await this.findAssignableEditor(body.editorId, m);
    const nextStatus: ManuscriptStatus = ['SUBMITTED', 'VALIDATION', 'INITIAL_SCREENING', 'AWAITING_EDITOR'].includes(
      m.status,
    )
      ? 'EDITOR_ASSIGNED'
      : m.status;

    await this.prisma.$transaction(async (tx) => {
      const assigned = await tx.manuscript.updateMany({
        where: { id, status: m.status },
        data: { assignedEditorId: editor.id, status: nextStatus },
      });
      if (assigned.count !== 1) {
        throw new ConflictException('This manuscript was updated by someone else. Reload it and try again.');
      }
      await tx.manuscriptStatusHistory.create({
        data: {
          manuscriptId: id,
          fromStatus: m.status,
          toStatus: nextStatus,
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
    @Param('id', ParseUUIDPipe) id: string,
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

    await this.access.assertAttachableManuscriptFile(body.mediaFileId, actor.id);

    const nextVersion = m.currentVersion + 1;
    await this.prisma.$transaction(async (tx) => {
      await changeManuscriptStatus(tx, {
        manuscriptId: id,
        from: 'REVISION_REQUESTED',
        to: 'REVISED_SUBMITTED',
        changedById: actor.id,
        note: `Revised manuscript v${nextVersion} submitted`,
        data: { currentVersion: nextVersion },
      });
      await tx.manuscriptVersion.create({
        data: {
          manuscriptId: id,
          versionNumber: nextVersion,
          mediaFileId: body.mediaFileId ?? null,
          authorResponse: body.authorResponse,
          uploadedById: actor.id,
        },
      });
    });

    return { versionNumber: nextVersion, status: 'REVISED_SUBMITTED' };
  }

  @Post(':id/recommendations')
  async addRecommendation(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(recommendationSchema))
    body: { recommendation: ReviewRecommendation; notes: string; isConfidential?: boolean },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const m = await this.prisma.manuscript.findUnique({ where: { id } });
    if (!m) throw new NotFoundException('Manuscript not found.');
    const { delegations } = await this.access.resolveEditorial(actor, m);
    if (!delegations.canSubmitRecommendations) {
      throw new ForbiddenException('You have not been delegated permission to submit recommendations.');
    }
    if (CLOSED_STATUSES.includes(m.status)) {
      throw new BadRequestException('Recommendations can only be added while the manuscript is in progress.');
    }

    const rec = await this.prisma.editorialRecommendation.create({
      data: {
        manuscriptId: id,
        authorId: actor.id,
        roleName: effectiveRolesOnJournal(actor, m.journalId)[0] ?? 'EDITOR',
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
    @Param('id', ParseUUIDPipe) id: string,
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
    const { delegations } = await this.access.resolveEditorial(actor, m);
    if (!delegations.canIssueFinalDecisions) {
      throw new ForbiddenException('Final editorial decisions require Chief Editor, Super Admin, or explicit delegated decision authority.');
    }
    if (!canIssueDecision(m.status, body.decision)) {
      throw new BadRequestException(
        `A manuscript in ${m.status.replace(/_/g, ' ').toLowerCase()} cannot be ${body.decision.replace(/_/g, ' ').toLowerCase()}.`,
      );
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
      await changeManuscriptStatus(tx, {
        manuscriptId: id,
        from: m.status,
        to: body.decision,
        changedById: actor.id,
        note: `Decision issued: ${body.decision}`,
        data: {
          decisionSummary: body.decisionLetter,
          decisionIssuedAt: new Date(),
          revisionDeadline,
          ...(body.decision === 'ACCEPTED' ? { acceptedAt: new Date() } : {}),
          ...(body.decision === 'REJECTED' ? { rejectedAt: new Date() } : {}),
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
    @Param('id', ParseUUIDPipe) id: string,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const m = await this.prisma.manuscript.findUnique({
      where: { id },
      include: { versions: true, assignments: true },
    });
    if (!m) throw new NotFoundException('Manuscript not found.');

    const version = m.versions.find((v) => v.mediaFileId === mediaId || v.supplementaryIds.includes(mediaId));
    if (!version) throw new NotFoundException('File does not belong to this manuscript.');

    const isAuthor = await this.access.isAuthor(actor, m);
    const isReviewer =
      !isAuthor &&
      m.assignments.some((a) => a.reviewerId === actor.id && REVIEWER_READABLE_STATUSES.includes(a.status));
    if (!isReviewer) await this.access.resolve(actor, m);

    const media = await this.prisma.mediaFile.findFirst({ where: { id: mediaId, deletedAt: null } });
    if (!media) throw new NotFoundException('File not found.');

    // Authors often put their own name in the file name, which would unblind the reviewer.
    const supplementaryIndex = version.supplementaryIds.indexOf(mediaId);
    const supplementarySuffix = supplementaryIndex >= 0 ? `-supplementary-${supplementaryIndex + 1}` : '';
    const extension = media.storageKey.split('.').pop() ?? 'pdf';
    const anonymousName = `${m.manuscriptNumber}-v${version.versionNumber}${supplementarySuffix}.${extension}`;

    return streamStoredFile(this.storage, res, media, {
      fileName: isReviewer && m.reviewModel === 'DOUBLE_ANONYMOUS' ? anonymousName : media.originalName,
      disposition: 'attachment',
      cacheControl: 'private, no-store',
    });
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
    private readonly access: ManuscriptAccessService,
  ) {}

  @Get('reviewers/pool')
  async searchPool(
    @CurrentAdmin() actor: RequestAdminContext,
    @Query('journalId') journalId?: string,
    @Query('q') q?: string,
  ) {
    const isPlatformAdmin = isGlobalAdmin(actor.roles);
    if (!isPlatformAdmin) {
      if (!journalId) throw new BadRequestException('Select a journal to search its reviewer pool.');
      if (!editorialLevelOnJournal(actor, journalId)) {
        throw new ForbiddenException('Only editorial personnel may search the reviewer pool.');
      }
      const { canInviteReviewers } = await this.access.delegationsFor(actor, journalId);
      if (!canInviteReviewers) {
        throw new ForbiddenException('You have not been delegated permission to invite reviewers for this journal.');
      }
    }

    const where: Prisma.AdminUserWhereInput = {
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
          where: { status: { in: ['INVITED', 'ACCEPTED', 'IN_PROGRESS', 'OVERDUE'] } },
          select: { id: true },
        },
        journalAssignments: {
          where: { journalId: journalId ?? undefined, isActive: true },
          select: { id: true },
          take: 1,
        },
      },
    });

    return {
      data: reviewers.map((r) => ({
        id: r.id,
        fullName: r.fullName,
        email: isPlatformAdmin || r.journalAssignments.length > 0 ? r.email : maskEmail(r.email),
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

  private async loadManuscriptForReviewerInvite(id: string, actor: RequestAdminContext) {
    const m = await this.prisma.manuscript.findUnique({
      where: { id },
      include: { journal: { select: { id: true, name: true } } },
    });
    if (!m) throw new NotFoundException('Manuscript not found.');
    const { delegations } = await this.access.resolveEditorial(actor, m);
    if (!delegations.canInviteReviewers) {
      throw new ForbiddenException('You have not been delegated permission to invite reviewers for this journal.');
    }
    if (!REVIEWER_INVITABLE_STATUSES.includes(m.status)) {
      throw new BadRequestException('Reviewers can only be invited while the manuscript is under editorial review.');
    }
    return m;
  }

  @Post('manuscripts/:id/reviewers')
  async inviteReviewer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(inviteReviewerSchema))
    body: { reviewerId: string; deadlineDays: number },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const m = await this.loadManuscriptForReviewerInvite(id, actor);

    const reviewer = await this.prisma.adminUser.findUnique({ where: { id: body.reviewerId } });
    if (!reviewer || !reviewer.isActive || reviewer.accountStatus !== 'ACTIVE') {
      throw new NotFoundException('Reviewer not found or inactive.');
    }
    if (isManuscriptAuthor(reviewer, m)) {
      throw new BadRequestException('Conflict of interest: an author of this manuscript cannot review it.');
    }
    if (reviewer.id === m.assignedEditorId) {
      throw new BadRequestException('The handling editor cannot also review this manuscript.');
    }

    const currentRound = m.currentVersion || 1;
    const existing = await this.prisma.reviewerAssignment.findUnique({
      where: {
        manuscriptId_reviewerId_roundNumber: {
          manuscriptId: m.id,
          reviewerId: reviewer.id,
          roundNumber: currentRound,
        },
      },
    });
    if (existing) {
      throw new ConflictException('This reviewer has already been invited for this revision round.');
    }

    const deadline = new Date(Date.now() + body.deadlineDays * 24 * 60 * 60 * 1000);
    const invToken = generateOpaqueToken(24);

    const assignment = await this.prisma.$transaction(async (tx) => {
      const a = await tx.reviewerAssignment.create({
        data: {
          manuscriptId: m.id,
          journalId: m.journalId,
          reviewerId: reviewer.id,
          invitedById: actor.id,
          roundNumber: currentRound,
          status: 'INVITED',
          invitationTokenHash: sha256Hex(invToken),
          deadline,
        },
      });
      const nextStatus = statusAfterReviewerInvited(m.status);
      if (nextStatus) {
        await changeManuscriptStatus(tx, {
          manuscriptId: m.id,
          from: m.status,
          to: nextStatus,
          changedById: actor.id,
          note: 'Reviewer invitation sent',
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
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(inviteReviewerByEmailSchema))
    body: { email: string; fullName: string; deadlineDays: number; message?: string | null },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const m = await this.loadManuscriptForReviewerInvite(id, actor);

    const email = body.email.trim().toLowerCase();
    if (isManuscriptAuthor({ email }, m)) {
      throw new BadRequestException('Conflict of interest: an author of this manuscript cannot review it.');
    }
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
  async remindReviewer(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() actor: RequestAdminContext) {
    const a = await this.prisma.reviewerAssignment.findUnique({
      where: { id },
      include: {
        manuscript: true,
        journal: { select: { id: true, name: true } },
        reviewer: { select: { email: true, fullName: true } },
      },
    });
    if (!a) throw new NotFoundException('Assignment not found.');
    const { delegations } = await this.access.resolveEditorial(actor, a.manuscript);
    if (!delegations.canInviteReviewers) {
      throw new ForbiddenException('You have not been delegated permission to manage reviewers for this journal.');
    }
    // Claiming the reminder first means two clicks can never send two emails.
    const claimed = await this.prisma.reviewerAssignment.updateMany({
      where: {
        id,
        status: { in: ['INVITED', 'ACCEPTED', 'IN_PROGRESS', 'OVERDUE'] },
        OR: [{ reminderSentAt: null }, { reminderSentAt: { lt: new Date(Date.now() - REMINDER_COOLDOWN_MS) } }],
      },
      data: { reminderSentAt: new Date() },
    });
    if (claimed.count !== 1) {
      throw new ConflictException('No reminder is due: one was sent in the last 24 hours, or the review is finished.');
    }

    const delivery = await this.mailer.sendReviewerReminder(a.reviewer.email, {
      reviewerName: a.reviewer.fullName,
      journalName: a.journal.name,
      manuscriptNumber: a.manuscript.manuscriptNumber,
      deadlineDate: a.deadline.toISOString().slice(0, 10),
      portalUrl: `${portalBaseUrl(this.config)}/reviewer`,
      journalId: a.journalId,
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
        status: ['ACCEPTED', 'IN_PROGRESS'].includes(a.status) && a.deadline.getTime() < now ? 'OVERDUE' : a.status,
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
          abstract: REVIEWER_READABLE_STATUSES.includes(a.status) ? a.manuscript.abstract : a.manuscript.abstract.slice(0, 320),
          keywords: a.manuscript.keywords,
          articleType: a.manuscript.articleType,
          reviewModel: a.manuscript.reviewModel,
          subjectArea: a.manuscript.subjectArea,
          currentVersion: a.manuscript.currentVersion,
          latestFileId: REVIEWER_READABLE_STATUSES.includes(a.status)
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
    @Param('id', ParseUUIDPipe) id: string,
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
    // Accepting or declining answers an invitation; recusal is also possible after accepting.
    const respondableFrom =
      body.action === 'RECUSE' ? (['INVITED', 'ACCEPTED', 'IN_PROGRESS', 'OVERDUE'] as const) : (['INVITED'] as const);
    if (!respondableFrom.some((status) => status === a.status)) {
      throw new BadRequestException(`Cannot respond to assignment in status ${a.status}.`);
    }
    if (body.action === 'ACCEPT') {
      if (body.coiDeclared || (await this.access.isAuthor(actor, a.manuscript))) {
        throw new BadRequestException('You have a conflict of interest on this manuscript, so please recuse yourself.');
      }
      if (!REVIEW_OPEN_STATUSES.includes(a.manuscript.status)) {
        throw new BadRequestException('This manuscript is no longer under review.');
      }
    }

    const nextStatus =
      body.action === 'ACCEPT' ? 'ACCEPTED' : body.action === 'DECLINE' ? 'DECLINED' : 'RECUSED';

    await this.prisma.$transaction(async (tx) => {
      const responded = await tx.reviewerAssignment.updateMany({
        where: { id: a.id, status: a.status },
        data: {
          status: nextStatus,
          coiDeclared: Boolean(body.coiDeclared),
          coiNotes: body.coiNotes ?? null,
          declineReason: body.declineReason ?? null,
          respondedAt: new Date(),
        },
      });
      if (responded.count !== 1) throw new ConflictException('This invitation was already answered.');
      if (nextStatus !== 'ACCEPTED') {
        await completeReviewRoundIfReady(tx, a.manuscriptId, actor.id);
      } else if (a.manuscript.status === 'REVIEWER_INVITED') {
        await changeManuscriptStatus(tx, {
          manuscriptId: a.manuscriptId,
          from: 'REVIEWER_INVITED',
          to: 'UNDER_REVIEW',
          changedById: actor.id,
          note: 'Reviewer accepted invitation',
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
    @Param('id', ParseUUIDPipe) id: string,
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
    if (!REVIEW_OPEN_STATUSES.includes(a.manuscript.status)) {
      throw new BadRequestException('This manuscript is no longer under review.');
    }
    if (await this.access.isAuthor(actor, a.manuscript)) {
      throw new ForbiddenException(CONFLICT_OF_INTEREST_MESSAGE);
    }

    const report = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.reviewerAssignment.updateMany({
        where: { id: a.id, status: { in: ['ACCEPTED', 'IN_PROGRESS', 'OVERDUE'] } },
        data: {
          status: body.isDraft ? 'IN_PROGRESS' : 'SUBMITTED',
          ...(body.isDraft ? {} : { submittedAt: new Date() }),
        },
      });
      if (claimed.count !== 1) throw new ConflictException('This review was already submitted.');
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
      if (!body.isDraft) await completeReviewRoundIfReady(tx, a.manuscriptId, actor.id);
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
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(extensionRequestSchema)) body: { days: number },
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    const a = await this.prisma.reviewerAssignment.findFirst({
      where: { id, reviewerId: actor.id, status: { in: ['INVITED', 'ACCEPTED', 'IN_PROGRESS', 'OVERDUE'] } },
    });
    if (!a) throw new NotFoundException('No open review assignment found.');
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
    const global = isGlobalAdmin(actor.roles);
    const assigned = Object.keys(actor.journalRoles ?? {}).filter((id) => editorialLevelOnJournal(actor, id));
    const allowed = global || (journalId ? assigned.includes(journalId) : assigned.length > 0);
    if (!allowed) {
      throw new ForbiddenException('Editorial overview is restricted to authorized editorial and administrative staff.');
    }
    const scopeJournalIds = journalId ? [journalId] : global ? undefined : assigned;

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
      this.prisma.manuscript.count({ where: msWhere }),
      this.prisma.manuscript.count({ where: { ...msWhere, status: { in: ['UNDER_REVIEW', 'REVIEWER_INVITED', 'RE_REVIEW'] } } }),
      this.prisma.manuscript.count({ where: { ...msWhere, status: { in: ['REVIEWS_RECEIVED', 'EDITORIAL_ASSESSMENT', 'DECISION_PENDING'] } } }),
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
