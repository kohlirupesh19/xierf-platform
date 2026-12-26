import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma, ManuscriptStatus, ArticleType } from '@prisma/client';
import type { Request } from 'express';
import { z } from 'zod';
import {
  CurrentAdmin,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { generateOpaqueToken, sha256Hex } from '../common/security';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { MailerService } from '../mailer/mailer.module';
import { assertJournalAccess, SuperAdminGuard } from '../auth/guards';

const appointChiefEditorSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  fullName: z.string().trim().min(2, 'Full name is required').max(140),
  journalIds: z.array(z.string().uuid()).min(1, 'Select at least one journal').max(50),
  appointmentStart: z.string().trim().optional().nullable(),
  appointmentEnd: z.string().trim().optional().nullable(),
  message: z.string().trim().max(1200).optional().nullable(),
  notes: z.string().trim().max(1200).optional().nullable(),
  allowCoChief: z.boolean().optional().default(false),
  assignExistingImmediately: z.boolean().optional().default(true),
  expiryDays: z.coerce.number().int().min(1).max(60).optional().default(7),
});

const replaceChiefEditorSchema = z.object({
  newUserId: z.string().uuid().optional().nullable(),
  newEmail: z.string().trim().email().toLowerCase().optional().nullable(),
  newFullName: z.string().trim().min(2).max(140).optional().nullable(),
  reason: z.string().trim().min(3, 'Provide a handover reason').max(800),
  notes: z.string().trim().max(1200).optional().nullable(),
  reassignOpenManuscripts: z.boolean().optional().default(true),
  appointmentStart: z.string().trim().optional().nullable(),
  appointmentEnd: z.string().trim().optional().nullable(),
  message: z.string().trim().max(1200).optional().nullable(),
});

const revokeInviteSchema = z.object({
  reason: z.string().trim().max(500).optional().nullable(),
});

const extendInviteSchema = z.object({
  days: z.coerce.number().int().min(1).max(60).default(7),
});

const revokeAssignmentSchema = z.object({
  reason: z.string().trim().max(500).optional().nullable(),
});

const OPEN_MANUSCRIPT_STATUSES: ManuscriptStatus[] = [
  'SUBMITTED',
  'VALIDATION',
  'INITIAL_SCREENING',
  'AWAITING_EDITOR',
  'EDITOR_ASSIGNED',
  'REVIEWER_SELECTION',
  'REVIEWER_INVITED',
  'UNDER_REVIEW',
  'REVIEWS_RECEIVED',
  'EDITORIAL_ASSESSMENT',
  'DECISION_PENDING',
  'REVISION_REQUESTED',
  'REVISED_SUBMITTED',
  'RE_REVIEW',
];

function portalBaseUrl(config: ConfigService): string {
  return (config.get<string>('ADMIN_APP_URL') || 'http://localhost:3001').replace(/\/$/, '');
}

function parseOptionalDate(raw?: string | null): Date | null {
  if (!raw || !raw.trim()) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function monthKey(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

@Controller('platform')
@UseGuards(SuperAdminGuard)
export class PlatformGovernanceController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly mailer: MailerService,
  ) {}

  // =========================================================
  // USER LOOKUP FOR CHIEF EDITOR APPOINTMENT
  // =========================================================

  @Get('users/lookup')
  async lookupUsers(@Query('q') q?: string) {
    const term = (q || '').trim();
    const where: Prisma.AdminUserWhereInput = {
      isActive: true,
      ...(term
        ? {
            OR: [
              { fullName: { contains: term, mode: 'insensitive' } },
              { email: { contains: term, mode: 'insensitive' } },
              { institution: { contains: term, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const users = await this.prisma.adminUser.findMany({
      where,
      take: 25,
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        fullName: true,
        email: true,
        institution: true,
        accountStatus: true,
        authenticationPolicy: true,
        userRoles: { select: { role: { select: { name: true } } } },
        journalAssignments: {
          where: { isActive: true, status: 'ACTIVE' },
          select: { journal: { select: { id: true, acronym: true } }, role: { select: { name: true } } },
        },
      },
    });
    return {
      data: users.map((u) => ({
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        institution: u.institution,
        accountStatus: u.accountStatus,
        authenticationPolicy: u.authenticationPolicy,
        roles: u.userRoles.map((ur) => ur.role.name),
        activeJournals: u.journalAssignments.map((ja) => ({
          id: ja.journal.id,
          acronym: ja.journal.acronym,
          roleName: ja.role?.name ?? null,
        })),
      })),
    };
  }

  // =========================================================
  // JOURNAL ASSIGNMENTS & CHIEF EDITOR APPOINTMENTS
  // =========================================================

  @Get('journal-assignments')
  async listJournalAssignments(
    @Query('q') q?: string,
    @Query('status') statusFilter?: string,
  ) {
    const now = new Date();
    const [journals, assignments, invitations, publicBoards, manuscriptCounts, articleCounts] =
      await Promise.all([
        this.prisma.journal.findMany({
          where: {
            deletedAt: null,
            ...(q?.trim()
              ? {
                  OR: [
                    { name: { contains: q.trim(), mode: 'insensitive' } },
                    { acronym: { contains: q.trim(), mode: 'insensitive' } },
                  ],
                }
              : {}),
          },
          orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
          select: {
            id: true,
            name: true,
            acronym: true,
            slug: true,
            status: true,
            isPublic: true,
            issnPrint: true,
            issnOnline: true,
            editorInChiefName: true,
          },
        }),
        this.prisma.userJournalAssignment.findMany({
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
                institution: true,
                accountStatus: true,
                isActive: true,
              },
            },
            role: { select: { name: true, displayName: true } },
          },
          orderBy: { assignedAt: 'desc' },
        }),
        this.prisma.userInvitation.findMany({
          where: { roleName: 'CHIEF_EDITOR' },
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.journalEditorialAssignment.groupBy({
          by: ['journalId'],
          where: { isActive: true },
          _count: { _all: true },
        }),
        this.prisma.manuscript.groupBy({
          by: ['journalId'],
          _count: { _all: true },
        }),
        this.prisma.article.groupBy({
          by: ['journalId'],
          where: { status: 'PUBLISHED', deletedAt: null },
          _count: { _all: true },
        }),
      ]);

    const boardMap = new Map(publicBoards.map((b) => [b.journalId, b._count._all]));
    const msMap = new Map(manuscriptCounts.map((m) => [m.journalId, m._count._all]));
    const artMap = new Map(articleCounts.filter((a) => a.journalId).map((a) => [a.journalId!, a._count._all]));

    const rows = journals.map((j) => {
      const jAssignments = assignments.filter((a) => a.journalId === j.id);
      const activeChiefs = jAssignments.filter(
        (a) => a.role?.name === 'CHIEF_EDITOR' && a.isActive && a.status === 'ACTIVE',
      );
      const suspendedChiefs = jAssignments.filter(
        (a) => a.role?.name === 'CHIEF_EDITOR' && a.status === 'SUSPENDED',
      );
      const pastChiefs = jAssignments.filter(
        (a) => a.role?.name === 'CHIEF_EDITOR' && (!a.isActive || a.status !== 'ACTIVE'),
      );
      const activeBoardUsers = jAssignments.filter(
        (a) => a.role?.name !== 'CHIEF_EDITOR' && a.isActive && a.status === 'ACTIVE',
      );

      const jInvites = invitations.filter(
        (inv) => inv.journalId === j.id || (inv.journalIds ?? []).includes(j.id),
      );
      const pendingInvites = jInvites.filter(
        (inv) => !inv.acceptedAt && !inv.revokedAt && inv.expiresAt > now,
      );
      const expiredInvites = jInvites.filter(
        (inv) => !inv.acceptedAt && !inv.revokedAt && inv.expiresAt <= now,
      );

      let assignmentStatus: 'ASSIGNED' | 'INVITATION_PENDING' | 'SUSPENDED' | 'UNASSIGNED' =
        'UNASSIGNED';
      if (activeChiefs.length > 0) {
        assignmentStatus = 'ASSIGNED';
      } else if (pendingInvites.length > 0) {
        assignmentStatus = 'INVITATION_PENDING';
      } else if (suspendedChiefs.length > 0) {
        assignmentStatus = 'SUSPENDED';
      }

      return {
        journal: j,
        assignmentStatus,
        activeChiefEditors: activeChiefs.map((a) => ({
          assignmentId: a.id,
          userId: a.userId,
          fullName: a.user.fullName,
          email: a.user.email,
          institution: a.user.institution,
          accountStatus: a.user.accountStatus,
          status: a.status,
          appointmentStart: a.appointmentStart?.toISOString() ?? null,
          appointmentEnd: a.appointmentEnd?.toISOString() ?? null,
          assignedAt: a.assignedAt.toISOString(),
          notes: a.notes ?? null,
        })),
        pendingInvitations: pendingInvites.map((inv) => ({
          id: inv.id,
          email: inv.email,
          fullName: inv.fullName,
          expiresAt: inv.expiresAt.toISOString(),
          resentCount: inv.resentCount,
          lastSentAt: inv.lastSentAt?.toISOString() ?? inv.createdAt.toISOString(),
          journalCount: Array.from(new Set([...(inv.journalIds ?? []), ...(inv.journalId ? [inv.journalId] : [])])).length,
        })),
        expiredInvitationCount: expiredInvites.length,
        pastChiefCount: pastChiefs.length,
        editorialTeamCount: activeBoardUsers.length,
        publicBoardCount: boardMap.get(j.id) ?? 0,
        manuscriptCount: msMap.get(j.id) ?? 0,
        publishedArticleCount: artMap.get(j.id) ?? 0,
      };
    });

    const summary = {
      totalJournals: rows.length,
      assigned: rows.filter((r) => r.assignmentStatus === 'ASSIGNED').length,
      unassigned: rows.filter((r) => r.assignmentStatus === 'UNASSIGNED').length,
      invitationPending: rows.filter((r) => r.assignmentStatus === 'INVITATION_PENDING').length,
      suspended: rows.filter((r) => r.assignmentStatus === 'SUSPENDED').length,
      activeChiefEditors: new Set(rows.flatMap((r) => r.activeChiefEditors.map((c) => c.userId))).size,
    };

    const filtered = statusFilter && statusFilter !== 'ALL'
      ? rows.filter((r) => r.assignmentStatus === statusFilter)
      : rows;

    return { summary, data: filtered };
  }

  @Get('journal-assignments/:journalId/history')
  async getJournalAssignmentHistory(@Param('journalId', ParseUUIDPipe) journalId: string) {
    const journal = await this.prisma.journal.findUnique({
      where: { id: journalId },
      select: { id: true, name: true, acronym: true },
    });
    if (!journal) throw new NotFoundException('Journal not found.');

    const [assignments, invitations] = await Promise.all([
      this.prisma.userJournalAssignment.findMany({
        where: { journalId },
        orderBy: { assignedAt: 'desc' },
        include: {
          user: { select: { id: true, fullName: true, email: true, institution: true } },
          role: { select: { name: true, displayName: true } },
        },
      }),
      this.prisma.userInvitation.findMany({
        where: {
          OR: [{ journalId }, { journalIds: { has: journalId } }],
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      journal,
      assignments: assignments.map((a) => ({
        id: a.id,
        userId: a.userId,
        fullName: a.user.fullName,
        email: a.user.email,
        institution: a.user.institution,
        roleName: a.role?.name ?? null,
        roleDisplayName: a.role?.displayName ?? null,
        designation: a.designation,
        status: a.status,
        isActive: a.isActive,
        appointmentStart: a.appointmentStart?.toISOString() ?? null,
        appointmentEnd: a.appointmentEnd?.toISOString() ?? null,
        assignedAt: a.assignedAt.toISOString(),
        replacedAt: a.replacedAt?.toISOString() ?? null,
        revokedReason: a.revokedReason ?? null,
        notes: a.notes ?? null,
      })),
      invitations: invitations.map((inv) => ({
        id: inv.id,
        email: inv.email,
        fullName: inv.fullName,
        roleName: inv.roleName,
        status: inv.revokedAt
          ? 'REVOKED'
          : inv.acceptedAt
            ? 'ACCEPTED'
            : inv.expiresAt <= new Date()
              ? 'EXPIRED'
              : 'PENDING',
        expiresAt: inv.expiresAt.toISOString(),
        acceptedAt: inv.acceptedAt?.toISOString() ?? null,
        revokedAt: inv.revokedAt?.toISOString() ?? null,
        revokedReason: inv.revokedReason ?? null,
        resentCount: inv.resentCount,
        createdAt: inv.createdAt.toISOString(),
      })),
    };
  }

  @Post('chief-editor-invitations')
  async appointOrInviteChiefEditor(
    @Body(new ZodValidationPipe(appointChiefEditorSchema))
    body: z.infer<typeof appointChiefEditorSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const uniqueJournalIds = Array.from(new Set(body.journalIds));
    const journals = await this.prisma.journal.findMany({
      where: { id: { in: uniqueJournalIds }, deletedAt: null },
      select: { id: true, name: true, acronym: true },
    });
    if (journals.length !== uniqueJournalIds.length) {
      throw new NotFoundException('One or more selected journals could not be found.');
    }

    const chiefRole = await this.prisma.role.findUnique({ where: { name: 'CHIEF_EDITOR' } });
    if (!chiefRole) throw new BadRequestException('CHIEF_EDITOR role is not configured.');

    // Check accidental duplicate active Chief Editor unless co-chief explicitly allowed
    if (!body.allowCoChief) {
      const existingChiefs = await this.prisma.userJournalAssignment.findMany({
        where: {
          journalId: { in: uniqueJournalIds },
          roleId: chiefRole.id,
          isActive: true,
          status: 'ACTIVE',
        },
        include: {
          user: { select: { email: true, fullName: true } },
          journal: { select: { acronym: true } },
        },
      });
      const conflicts = existingChiefs.filter((ec) => ec.user.email !== body.email);
      if (conflicts.length > 0) {
        const list = conflicts.map((c) => `${c.journal.acronym} (${c.user.fullName})`).join(', ');
        throw new ConflictException(
          `Active Chief Editor already assigned on: ${list}. Enable "Allow Co-Chief Editor" or use Replace Chief Editor for a controlled handover.`,
        );
      }
    }

    const startDate = parseOptionalDate(body.appointmentStart) ?? new Date();
    const endDate = parseOptionalDate(body.appointmentEnd);
    const existingUser = await this.prisma.adminUser.findUnique({ where: { email: body.email } });
    const journalLabel = journals.map((j) => `${j.name} (${j.acronym})`).join(', ');

    // Case A: Existing active account + immediate assignment enabled (no duplicate user, no password reset!)
    if (existingUser && body.assignExistingImmediately) {
      await this.prisma.$transaction(async (tx) => {
        await tx.userRole.upsert({
          where: { userId_roleId: { userId: existingUser.id, roleId: chiefRole.id } },
          create: { userId: existingUser.id, roleId: chiefRole.id },
          update: {},
        });
        for (const j of journals) {
          await tx.userJournalAssignment.upsert({
            where: { userId_journalId: { userId: existingUser.id, journalId: j.id } },
            create: {
              userId: existingUser.id,
              journalId: j.id,
              roleId: chiefRole.id,
              designation: 'Chief Editor',
              appointmentStart: startDate,
              appointmentEnd: endDate,
              isActive: true,
              status: 'ACTIVE',
              assignedById: actor.id,
              notes: body.notes ?? null,
            },
            update: {
              roleId: chiefRole.id,
              designation: 'Chief Editor',
              appointmentStart: startDate,
              appointmentEnd: endDate,
              isActive: true,
              status: 'ACTIVE',
              replacedAt: null,
              replacedById: null,
              revokedReason: null,
              notes: body.notes ?? null,
            },
          });
        }
        await tx.inAppNotification.create({
          data: {
            userId: existingUser.id,
            journalId: journals[0].id,
            title: 'Chief Editor Appointment Activated',
            message: `You have been appointed as Chief Editor for: ${journals.map((j) => j.acronym).join(', ')}.`,
            linkUrl: '/editorial',
          },
        });
      });

      let emailSent = false;
      let emailError: string | undefined;
      if (this.mailer.isConfigured()) {
        const res = await this.mailer.sendEditorialInvitation(existingUser.email, {
          userName: existingUser.fullName,
          roleLabel: 'Chief Editor',
          journalName: journalLabel,
          acceptUrl: `${portalBaseUrl(this.config)}/editorial`,
          expiryDays: body.expiryDays,
          message: body.message || 'Your Chief Editor appointment has been activated on your existing XIERF account. Sign in to access your assigned journal workspace(s).',
          journalId: journals[0].id,
        });
        emailSent = res.sent;
        emailError = res.error;
      }

      await this.audit.log({
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'platform.chief_editor.appointed',
        resourceType: 'user_journal_assignment',
        resourceId: existingUser.id,
        outcome: 'SUCCESS',
        ipAddress: getClientIp(req),
        metadata: {
          appointeeEmail: existingUser.email,
          journalIds: uniqueJournalIds,
          journalAcronyms: journals.map((j) => j.acronym),
          allowCoChief: body.allowCoChief,
          mode: 'EXISTING_ACCOUNT_DIRECT',
          emailSent,
        },
      });

      return {
        mode: 'DIRECT_ASSIGNMENT',
        userId: existingUser.id,
        journals,
        emailSent,
        emailError,
      };
    }

    // Case B: New user (or explicit invitation flow) -> create single multi-journal invitation
    const existingPending = await this.prisma.userInvitation.findFirst({
      where: {
        email: body.email,
        roleName: 'CHIEF_EDITOR',
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        OR: [
          { journalId: { in: uniqueJournalIds } },
          { journalIds: { hasSome: uniqueJournalIds } },
        ],
      },
    });
    if (existingPending) {
      throw new ConflictException(
        'An active pending Chief Editor invitation already exists for this email and one or more selected journals. Use Resend or Revoke instead.',
      );
    }

    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(Date.now() + body.expiryDays * 24 * 60 * 60 * 1000);
    const inv = await this.prisma.userInvitation.create({
      data: {
        email: body.email,
        fullName: body.fullName,
        roleName: 'CHIEF_EDITOR',
        designation: 'Chief Editor',
        journalId: uniqueJournalIds[0],
        journalIds: uniqueJournalIds,
        appointmentStart: startDate,
        appointmentEnd: endDate,
        tokenHash: sha256Hex(rawToken),
        invitedById: actor.id,
        message: body.message ?? null,
        notes: body.notes ?? null,
        lastSentAt: new Date(),
        expiresAt,
      },
    });

    const acceptUrl = `${portalBaseUrl(this.config)}/invitations/accept?token=${encodeURIComponent(rawToken)}`;
    let emailSent = false;
    let emailError: string | undefined;
    if (this.mailer.isConfigured()) {
      const res = await this.mailer.sendEditorialInvitation(body.email, {
        userName: body.fullName,
        roleLabel: 'Chief Editor',
        journalName: journalLabel,
        acceptUrl,
        expiryDays: body.expiryDays,
        message: body.message ?? null,
        journalId: uniqueJournalIds[0],
      });
      emailSent = res.sent;
      emailError = res.error;
    }

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'platform.chief_editor.invited',
      resourceType: 'user_invitation',
      resourceId: inv.id,
      outcome: 'SUCCESS',
      ipAddress: getClientIp(req),
      metadata: {
        email: body.email,
        journalIds: uniqueJournalIds,
        journalAcronyms: journals.map((j) => j.acronym),
        allowCoChief: body.allowCoChief,
        emailSent,
      },
    });

    return {
      mode: 'INVITATION_SENT',
      invitationId: inv.id,
      journals,
      expiresAt: expiresAt.toISOString(),
      emailSent,
      emailError,
    };
  }

  @Post('invitations/:id/resend')
  async resendInvitation(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const inv = await this.prisma.userInvitation.findUnique({ where: { id } });
    if (!inv) throw new NotFoundException('Invitation not found.');
    if (inv.acceptedAt) throw new BadRequestException('Invitation has already been accepted.');
    if (inv.revokedAt) throw new BadRequestException('Cannot resend a revoked invitation.');

    const targetIds = Array.from(new Set([...(inv.journalIds ?? []), ...(inv.journalId ? [inv.journalId] : [])]));
    const journals = targetIds.length
      ? await this.prisma.journal.findMany({
          where: { id: { in: targetIds } },
          select: { name: true, acronym: true },
        })
      : [];

    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await this.prisma.userInvitation.update({
      where: { id },
      data: {
        tokenHash: sha256Hex(rawToken),
        expiresAt,
        resentCount: inv.resentCount + 1,
        lastSentAt: new Date(),
      },
    });

    const acceptUrl = `${portalBaseUrl(this.config)}/invitations/accept?token=${encodeURIComponent(rawToken)}`;
    let emailSent = false;
    let emailError: string | undefined;
    if (this.mailer.isConfigured()) {
      const res = await this.mailer.sendEditorialInvitation(inv.email, {
        userName: inv.fullName,
        roleLabel: inv.roleName.replace(/_/g, ' '),
        journalName: journals.length ? journals.map((j) => `${j.name} (${j.acronym})`).join(', ') : null,
        acceptUrl,
        expiryDays: 7,
        message: inv.message,
        journalId: targetIds[0] ?? null,
      });
      emailSent = res.sent;
      emailError = res.error;
    }

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'platform.invitation.resent',
      resourceType: 'user_invitation',
      resourceId: id,
      ipAddress: getClientIp(req),
      metadata: { email: inv.email, resentCount: inv.resentCount + 1, emailSent },
    });

    return { ok: true, expiresAt: expiresAt.toISOString(), emailSent, emailError };
  }

  @Post('invitations/:id/revoke')
  async revokeInvitation(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(revokeInviteSchema)) body: z.infer<typeof revokeInviteSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const inv = await this.prisma.userInvitation.findUnique({ where: { id } });
    if (!inv) throw new NotFoundException('Invitation not found.');
    if (inv.acceptedAt) throw new BadRequestException('Cannot revoke an already accepted invitation.');

    await this.prisma.userInvitation.update({
      where: { id },
      data: {
        revokedAt: new Date(),
        revokedReason: body.reason ?? 'Revoked by Super Administrator',
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'platform.invitation.revoked',
      resourceType: 'user_invitation',
      resourceId: id,
      ipAddress: getClientIp(req),
      metadata: { email: inv.email, reason: body.reason ?? null },
    });
    return { ok: true };
  }

  @Post('invitations/:id/extend')
  async extendInvitation(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(extendInviteSchema)) body: z.infer<typeof extendInviteSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const inv = await this.prisma.userInvitation.findUnique({ where: { id } });
    if (!inv) throw new NotFoundException('Invitation not found.');
    if (inv.acceptedAt || inv.revokedAt) {
      throw new BadRequestException('Only pending or expired invitations can be extended.');
    }
    const baseTime = Math.max(Date.now(), inv.expiresAt.getTime());
    const nextExpiry = new Date(baseTime + body.days * 24 * 60 * 60 * 1000);
    await this.prisma.userInvitation.update({
      where: { id },
      data: { expiresAt: nextExpiry },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'platform.invitation.extended',
      resourceType: 'user_invitation',
      resourceId: id,
      ipAddress: getClientIp(req),
      metadata: { daysAdded: body.days, expiresAt: nextExpiry.toISOString() },
    });
    return { ok: true, expiresAt: nextExpiry.toISOString() };
  }

  @Delete('journal-assignments/:assignmentId')
  async revokeJournalAssignment(
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Body() body: { reason?: string } | undefined,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const parsed = revokeAssignmentSchema.safeParse(body ?? {});
    const reason = parsed.success ? parsed.data.reason ?? 'Removed by Super Administrator' : 'Removed by Super Administrator';

    const assignment = await this.prisma.userJournalAssignment.findUnique({
      where: { id: assignmentId },
      include: {
        user: { select: { email: true, fullName: true } },
        journal: { select: { acronym: true } },
      },
    });
    if (!assignment) throw new NotFoundException('Journal assignment not found.');

    await this.prisma.userJournalAssignment.update({
      where: { id: assignmentId },
      data: {
        isActive: false,
        status: 'ENDED',
        appointmentEnd: new Date(),
        revokedReason: reason,
      },
    });

    await this.prisma.inAppNotification.create({
      data: {
        userId: assignment.userId,
        journalId: assignment.journalId,
        title: `Journal Assignment Ended: ${assignment.journal.acronym}`,
        message: `Your assignment on ${assignment.journal.acronym} has been ended by the platform administrator.`,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'platform.assignment.revoked',
      resourceType: 'user_journal_assignment',
      resourceId: assignmentId,
      ipAddress: getClientIp(req),
      metadata: {
        userEmail: assignment.user.email,
        journalAcronym: assignment.journal.acronym,
        reason,
      },
    });

    return { ok: true };
  }

  @Post('journal-assignments/:journalId/replace-chief')
  async replaceChiefEditor(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @Body(new ZodValidationPipe(replaceChiefEditorSchema))
    body: z.infer<typeof replaceChiefEditorSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const journal = await this.prisma.journal.findFirst({
      where: { id: journalId, deletedAt: null },
      select: { id: true, name: true, acronym: true },
    });
    if (!journal) throw new NotFoundException('Journal not found.');

    const chiefRole = await this.prisma.role.findUnique({ where: { name: 'CHIEF_EDITOR' } });
    if (!chiefRole) throw new BadRequestException('CHIEF_EDITOR role is not configured.');

    if (!body.newUserId && !body.newEmail) {
      throw new BadRequestException('Select an existing user or provide a new Chief Editor email address.');
    }

    const oldChiefAssignments = await this.prisma.userJournalAssignment.findMany({
      where: { journalId, roleId: chiefRole.id, isActive: true, status: 'ACTIVE' },
      include: { user: { select: { id: true, email: true, fullName: true } } },
    });
    const oldChiefUserIds = oldChiefAssignments.map((a) => a.userId);

    const targetExistingUser = body.newUserId
      ? await this.prisma.adminUser.findUnique({ where: { id: body.newUserId } })
      : body.newEmail
        ? await this.prisma.adminUser.findUnique({ where: { email: body.newEmail } })
        : null;

    if (body.newUserId && !targetExistingUser) {
      throw new NotFoundException('Selected replacement user was not found.');
    }
    if (!targetExistingUser && !body.newFullName) {
      throw new BadRequestException('Full name is required when inviting a new Chief Editor.');
    }

    const now = new Date();
    const startDate = parseOptionalDate(body.appointmentStart) ?? now;
    const endDate = parseOptionalDate(body.appointmentEnd);

    let reassignedCount = 0;
    let invitationId: string | null = null;
    let emailSent = false;
    let emailError: string | undefined;

    await this.prisma.$transaction(async (tx) => {
      // 1. Preserve old appointment(s) as REPLACED and immediately revoke journal access
      if (oldChiefAssignments.length > 0) {
        await tx.userJournalAssignment.updateMany({
          where: { id: { in: oldChiefAssignments.map((a) => a.id) } },
          data: {
            isActive: false,
            status: 'REPLACED',
            appointmentEnd: now,
            replacedAt: now,
            replacedById: targetExistingUser?.id ?? null,
            revokedReason: body.reason,
          },
        });
      }

      // 2. Assign existing replacement user immediately & optionally reassign open manuscripts
      if (targetExistingUser) {
        await tx.userRole.upsert({
          where: { userId_roleId: { userId: targetExistingUser.id, roleId: chiefRole.id } },
          create: { userId: targetExistingUser.id, roleId: chiefRole.id },
          update: {},
        });

        await tx.userJournalAssignment.upsert({
          where: { userId_journalId: { userId: targetExistingUser.id, journalId } },
          create: {
            userId: targetExistingUser.id,
            journalId,
            roleId: chiefRole.id,
            designation: 'Chief Editor',
            appointmentStart: startDate,
            appointmentEnd: endDate,
            isActive: true,
            status: 'ACTIVE',
            assignedById: actor.id,
            notes: body.notes ?? `Handover: ${body.reason}`,
          },
          update: {
            roleId: chiefRole.id,
            designation: 'Chief Editor',
            appointmentStart: startDate,
            appointmentEnd: endDate,
            isActive: true,
            status: 'ACTIVE',
            replacedAt: null,
            replacedById: null,
            revokedReason: null,
            notes: body.notes ?? `Handover: ${body.reason}`,
          },
        });

        if (body.reassignOpenManuscripts && oldChiefUserIds.length > 0) {
          const moved = await tx.manuscript.updateMany({
            where: {
              journalId,
              assignedEditorId: { in: oldChiefUserIds },
              status: { in: OPEN_MANUSCRIPT_STATUSES },
            },
            data: { assignedEditorId: targetExistingUser.id },
          });
          reassignedCount = moved.count;
        }

        await tx.inAppNotification.create({
          data: {
            userId: targetExistingUser.id,
            journalId,
            title: `Appointed Chief Editor — ${journal.acronym}`,
            message: `You have been appointed as Chief Editor of ${journal.name}.${reassignedCount ? ` ${reassignedCount} open manuscript(s) were transferred to you.` : ''}`,
            linkUrl: '/editorial',
          },
        });
      }

      // Notify outgoing Chief Editor(s)
      for (const oldId of oldChiefUserIds) {
        if (oldId === targetExistingUser?.id) continue;
        await tx.inAppNotification.create({
          data: {
            userId: oldId,
            journalId,
            title: `Chief Editor Handover — ${journal.acronym}`,
            message: `Your Chief Editor appointment for ${journal.name} has been transitioned. Reason: ${body.reason}`,
          },
        });
      }
    });

    // If replacement is a brand-new email, issue invitation
    if (!targetExistingUser && body.newEmail && body.newFullName) {
      const rawToken = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const inv = await this.prisma.userInvitation.create({
        data: {
          email: body.newEmail,
          fullName: body.newFullName,
          roleName: 'CHIEF_EDITOR',
          designation: 'Chief Editor',
          journalId,
          journalIds: [journalId],
          appointmentStart: startDate,
          appointmentEnd: endDate,
          tokenHash: sha256Hex(rawToken),
          invitedById: actor.id,
          message: body.message ?? `Chief Editor handover invitation for ${journal.name}.`,
          notes: body.notes ?? `Replaced previous Chief Editor: ${body.reason}`,
          lastSentAt: now,
          expiresAt,
        },
      });
      invitationId = inv.id;

      if (this.mailer.isConfigured()) {
        const acceptUrl = `${portalBaseUrl(this.config)}/invitations/accept?token=${encodeURIComponent(rawToken)}`;
        const res = await this.mailer.sendEditorialInvitation(body.newEmail, {
          userName: body.newFullName,
          roleLabel: 'Chief Editor',
          journalName: `${journal.name} (${journal.acronym})`,
          acceptUrl,
          expiryDays: 7,
          message: body.message ?? null,
          journalId,
        });
        emailSent = res.sent;
        emailError = res.error;
      }
    }

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'platform.chief_editor.replaced',
      resourceType: 'journal',
      resourceId: journalId,
      ipAddress: getClientIp(req),
      metadata: {
        journalAcronym: journal.acronym,
        outgoingChiefEmails: oldChiefAssignments.map((a) => a.user.email),
        incomingEmail: targetExistingUser?.email ?? body.newEmail,
        mode: targetExistingUser ? 'HANDOVER_IMMEDIATE' : 'HANDOVER_INVITED',
        reassignedOpenManuscripts: reassignedCount,
        reason: body.reason,
        invitationId,
        emailSent,
      },
    });

    return {
      ok: true,
      mode: targetExistingUser ? 'HANDOVER_IMMEDIATE' : 'HANDOVER_INVITED',
      replacedCount: oldChiefAssignments.length,
      reassignedManuscripts: reassignedCount,
      invitationId,
      emailSent,
      emailError,
    };
  }

  // =========================================================
  // EDITORIAL GOVERNANCE DIRECTORY & ORGANIZATIONAL TREE
  // =========================================================

  @Get('editorial-governance')
  async getEditorialGovernance(
    @Query('q') q?: string,
    @Query('journalId') journalId?: string,
    @Query('role') roleFilter?: string,
    @Query('status') statusFilter?: string,
  ) {
    const [journals, userAssignments, reviewerCounts, publicBoardMembers] = await Promise.all([
      this.prisma.journal.findMany({
        where: { deletedAt: null, ...(journalId ? { id: journalId } : {}) },
        orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, acronym: true, slug: true, status: true },
      }),
      this.prisma.userJournalAssignment.findMany({
        where: journalId ? { journalId } : undefined,
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              institution: true,
              department: true,
              country: true,
              orcid: true,
              accountStatus: true,
            },
          },
          journal: { select: { id: true, name: true, acronym: true } },
          role: { select: { name: true, displayName: true } },
        },
        orderBy: { assignedAt: 'desc' },
      }),
      this.prisma.reviewerAssignment.findMany({
        where: journalId ? { journalId } : undefined,
        select: {
          journalId: true,
          reviewerId: true,
          status: true,
          reviewer: {
            select: { id: true, fullName: true, email: true, institution: true, country: true },
          },
        },
      }),
      this.prisma.journalEditorialAssignment.findMany({
        where: journalId ? { journalId, member: { deletedAt: null } } : { member: { deletedAt: null } },
        include: {
          member: {
            select: {
              id: true,
              fullName: true,
              publicEmail: true,
              institution: true,
              country: true,
              academicDesignation: true,
            },
          },
          journal: { select: { id: true, name: true, acronym: true } },
        },
      }),
    ]);

    const directory: Array<{
      id: string;
      source: 'PLATFORM_ACCOUNT' | 'PUBLIC_BOARD';
      fullName: string;
      email: string | null;
      institution: string | null;
      country: string | null;
      roleName: string;
      designation: string | null;
      journalId: string;
      journalAcronym: string;
      journalName: string;
      status: string;
      appointmentStart: string | null;
      appointmentEnd: string | null;
    }> = [];

    for (const a of userAssignments) {
      directory.push({
        id: `ua-${a.id}`,
        source: 'PLATFORM_ACCOUNT',
        fullName: a.user.fullName,
        email: a.user.email,
        institution: a.user.institution,
        country: a.user.country,
        roleName: a.role?.name ?? 'UNSPECIFIED',
        designation: a.designation ?? a.role?.displayName ?? null,
        journalId: a.journalId,
        journalAcronym: a.journal.acronym,
        journalName: a.journal.name,
        status: a.status,
        appointmentStart: a.appointmentStart?.toISOString() ?? null,
        appointmentEnd: a.appointmentEnd?.toISOString() ?? null,
      });
    }

    for (const b of publicBoardMembers) {
      directory.push({
        id: `pb-${b.id}`,
        source: 'PUBLIC_BOARD',
        fullName: b.member.fullName,
        email: b.member.publicEmail,
        institution: b.member.institution,
        country: b.member.country,
        roleName: b.role,
        designation: b.member.academicDesignation ?? b.role.replace(/_/g, ' '),
        journalId: b.journalId,
        journalAcronym: b.journal.acronym,
        journalName: b.journal.name,
        status: b.isActive ? 'ACTIVE' : 'INACTIVE',
        appointmentStart: b.appointmentStart?.toISOString() ?? null,
        appointmentEnd: b.appointmentEnd?.toISOString() ?? null,
      });
    }

    const search = (q || '').trim().toLowerCase();
    const filteredDirectory = directory.filter((row) => {
      if (roleFilter && roleFilter !== 'ALL' && row.roleName !== roleFilter) return false;
      if (statusFilter && statusFilter !== 'ALL' && row.status !== statusFilter) return false;
      if (search) {
        const hay = `${row.fullName} ${row.email ?? ''} ${row.institution ?? ''} ${row.journalAcronym} ${row.roleName} ${row.designation ?? ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    // Visual org tree from real DB relations
    const orgTree = journals.map((j) => {
      const jUa = userAssignments.filter((a) => a.journalId === j.id && a.isActive && a.status === 'ACTIVE');
      const chiefEditors = jUa
        .filter((a) => a.role?.name === 'CHIEF_EDITOR')
        .map((a) => ({
          id: a.userId,
          fullName: a.user.fullName,
          email: a.user.email,
          institution: a.user.institution,
          designation: a.designation ?? 'Chief Editor',
        }));

      const editorialBoard = jUa
        .filter((a) => a.role?.name !== 'CHIEF_EDITOR')
        .map((a) => ({
          id: a.userId,
          fullName: a.user.fullName,
          email: a.user.email,
          roleName: a.role?.name ?? 'MEMBER',
          designation: a.designation ?? a.role?.displayName ?? 'Editorial Board',
          source: 'PLATFORM_ACCOUNT' as const,
        }));

      const publicOnlyBoard = publicBoardMembers
        .filter((b) => b.journalId === j.id && b.isActive)
        .map((b) => ({
          id: b.member.id,
          fullName: b.member.fullName,
          email: b.member.publicEmail,
          roleName: b.role,
          designation: b.member.academicDesignation ?? b.role.replace(/_/g, ' '),
          source: 'PUBLIC_BOARD' as const,
        }));

      const revMap = new Map<string, { id: string; fullName: string; email: string; institution: string | null; activeReviews: number; completedReviews: number }>();
      for (const r of reviewerCounts.filter((x) => x.journalId === j.id)) {
        const cur = revMap.get(r.reviewerId) ?? {
          id: r.reviewer.id,
          fullName: r.reviewer.fullName,
          email: r.reviewer.email,
          institution: r.reviewer.institution,
          activeReviews: 0,
          completedReviews: 0,
        };
        if (['INVITED', 'ACCEPTED', 'IN_PROGRESS', 'OVERDUE'].includes(r.status)) cur.activeReviews += 1;
        if (r.status === 'SUBMITTED') cur.completedReviews += 1;
        revMap.set(r.reviewerId, cur);
      }

      return {
        journal: j,
        chiefEditors,
        editorialBoard: [...editorialBoard, ...publicOnlyBoard],
        reviewers: Array.from(revMap.values()),
      };
    });

    const summary = {
      totalJournals: journals.length,
      unassignedJournals: orgTree.filter((t) => t.chiefEditors.length === 0).length,
      activeChiefEditors: new Set(orgTree.flatMap((t) => t.chiefEditors.map((c) => c.id))).size,
      activeBoardMembers: directory.filter((d) => d.status === 'ACTIVE' && d.roleName !== 'CHIEF_EDITOR').length,
      activeReviewers: new Set(reviewerCounts.map((r) => r.reviewerId)).size,
    };

    return { summary, directory: filteredDirectory, orgTree };
  }

  // =========================================================
  // COMPREHENSIVE SUPER ADMIN ANALYTICS (REAL DB QUERIES)
  // =========================================================

  @Get('analytics/overview')
  async getPlatformAnalytics(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('journalId') journalId?: string,
    @Query('status') status?: string,
    @Query('articleType') articleType?: string,
  ) {
    const now = new Date();
    const fromDate = parseOptionalDate(from);
    const toDate = parseOptionalDate(to);
    if (toDate) toDate.setUTCHours(23, 59, 59, 999);

    const msWhere: Prisma.ManuscriptWhereInput = {
      ...(journalId ? { journalId } : {}),
      ...(status ? { status: status as ManuscriptStatus } : {}),
      ...(articleType ? { articleType: articleType as ArticleType } : {}),
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    };

    const [
      journals,
      chiefRole,
      userRoles,
      pendingInvitations,
      activeAssignments,
      manuscripts,
      reviewerAssignments,
      decisions,
      publishedArticles,
    ] = await Promise.all([
      this.prisma.journal.findMany({
        where: { deletedAt: null },
        select: { id: true, name: true, acronym: true, status: true, isPublic: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.role.findUnique({ where: { name: 'CHIEF_EDITOR' }, select: { id: true } }),
      this.prisma.userRole.findMany({
        select: { userId: true, role: { select: { name: true } } },
      }),
      this.prisma.userInvitation.count({
        where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: now } },
      }),
      this.prisma.userJournalAssignment.findMany({
        where: { isActive: true, status: 'ACTIVE' },
        select: {
          userId: true,
          journalId: true,
          roleId: true,
          user: { select: { fullName: true, email: true } },
          role: { select: { name: true } },
          journal: { select: { acronym: true } },
        },
      }),
      this.prisma.manuscript.findMany({
        where: msWhere,
        select: {
          id: true,
          manuscriptNumber: true,
          journalId: true,
          status: true,
          articleType: true,
          assignedEditorId: true,
          createdAt: true,
          submittedAt: true,
          acceptedAt: true,
          rejectedAt: true,
          decisionIssuedAt: true,
          journal: { select: { acronym: true, name: true } },
          assignedEditor: { select: { id: true, fullName: true, email: true } },
        },
      }),
      this.prisma.reviewerAssignment.findMany({
        where: journalId ? { journalId } : undefined,
        select: {
          id: true,
          journalId: true,
          reviewerId: true,
          status: true,
          deadline: true,
          invitedAt: true,
          respondedAt: true,
          submittedAt: true,
          reviewer: { select: { fullName: true, email: true } },
        },
      }),
      this.prisma.editorialDecision.findMany({
        where: journalId ? { manuscript: { journalId } } : undefined,
        select: {
          manuscriptId: true,
          decision: true,
          createdAt: true,
          manuscript: { select: { submittedAt: true, createdAt: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.article.count({
        where: { status: 'PUBLISHED', deletedAt: null, ...(journalId ? { journalId } : {}) },
      }),
    ]);

    const roleUsers = (name: string) =>
      new Set(userRoles.filter((ur) => ur.role.name === name).map((ur) => ur.userId)).size;

    const assignedJournalIds = new Set(
      activeAssignments
        .filter((a) => chiefRole && a.roleId === chiefRole.id)
        .map((a) => a.journalId),
    );

    const statusCounts: Record<string, number> = {};
    const monthlyMap = new Map<string, number>();
    const editorWorkloadMap = new Map<string, { id: string; fullName: string; email: string; active: number; decisionPending: number; completed: number }>();

    for (const m of manuscripts) {
      statusCounts[m.status] = (statusCounts[m.status] ?? 0) + 1;
      const mk = monthKey(m.submittedAt ?? m.createdAt);
      monthlyMap.set(mk, (monthlyMap.get(mk) ?? 0) + 1);
      if (m.assignedEditor) {
        const cur = editorWorkloadMap.get(m.assignedEditor.id) ?? {
          id: m.assignedEditor.id,
          fullName: m.assignedEditor.fullName,
          email: m.assignedEditor.email,
          active: 0,
          decisionPending: 0,
          completed: 0,
        };
        if (OPEN_MANUSCRIPT_STATUSES.includes(m.status)) cur.active += 1;
        if (m.status === 'DECISION_PENDING' || m.status === 'REVIEWS_RECEIVED') cur.decisionPending += 1;
        if (['ACCEPTED', 'REJECTED', 'PRODUCTION'].includes(m.status)) cur.completed += 1;
        editorWorkloadMap.set(m.assignedEditor.id, cur);
      }
    }

    // Build chronological last 6 months minimum trend (padded with 0 where no real submissions occurred)
    const submissionsTrend: Array<{ month: string; count: number }> = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = monthKey(d);
      submissionsTrend.push({ month: key, count: monthlyMap.get(key) ?? 0 });
    }
    for (const [k, v] of monthlyMap.entries()) {
      if (!submissionsTrend.some((t) => t.month === k)) {
        submissionsTrend.push({ month: k, count: v });
      }
    }
    submissionsTrend.sort((a, b) => a.month.localeCompare(b.month));

    // Review turnaround (average days from invitedAt to submittedAt on submitted reviews)
    const completedReviews = reviewerAssignments.filter((r) => r.submittedAt);
    const avgReviewTurnaroundDays = completedReviews.length
      ? Number(
          (
            completedReviews.reduce(
              (acc, r) => acc + Math.max(0, r.submittedAt!.getTime() - r.invitedAt.getTime()) / 86_400_000,
              0,
            ) / completedReviews.length
          ).toFixed(1),
        )
      : null;

    // Review invitation acceptance rate
    const respondedInvites = reviewerAssignments.filter((r) =>
      ['ACCEPTED', 'IN_PROGRESS', 'SUBMITTED', 'DECLINED', 'RECUSED'].includes(r.status),
    );
    const acceptedInvites = reviewerAssignments.filter((r) =>
      ['ACCEPTED', 'IN_PROGRESS', 'SUBMITTED'].includes(r.status),
    );
    const reviewAcceptanceRate = respondedInvites.length
      ? Math.round((acceptedInvites.length / respondedInvites.length) * 100)
      : null;

    const overdueReviews = reviewerAssignments.filter(
      (r) =>
        r.status === 'OVERDUE' ||
        (['INVITED', 'ACCEPTED', 'IN_PROGRESS'].includes(r.status) && r.deadline < now),
    ).length;

    // Time to first decision (avg days from submittedAt/createdAt to earliest EditorialDecision per manuscript)
    const firstDecisionByMs = new Map<string, number>();
    for (const dec of decisions) {
      if (firstDecisionByMs.has(dec.manuscriptId)) continue;
      const start = dec.manuscript.submittedAt ?? dec.manuscript.createdAt;
      firstDecisionByMs.set(
        dec.manuscriptId,
        Math.max(0, (dec.createdAt.getTime() - start.getTime()) / 86_400_000),
      );
    }
    const decisionDaysArr = Array.from(firstDecisionByMs.values());
    const avgTimeToFirstDecisionDays = decisionDaysArr.length
      ? Number((decisionDaysArr.reduce((a, b) => a + b, 0) / decisionDaysArr.length).toFixed(1))
      : null;

    // Reviewer workload
    const reviewerWorkloadMap = new Map<string, { id: string; fullName: string; email: string; active: number; completed: number; overdue: number }>();
    for (const r of reviewerAssignments) {
      const cur = reviewerWorkloadMap.get(r.reviewerId) ?? {
        id: r.reviewerId,
        fullName: r.reviewer.fullName,
        email: r.reviewer.email,
        active: 0,
        completed: 0,
        overdue: 0,
      };
      if (r.status === 'SUBMITTED') cur.completed += 1;
      else if (r.status === 'OVERDUE' || (['INVITED', 'ACCEPTED', 'IN_PROGRESS'].includes(r.status) && r.deadline < now)) {
        cur.overdue += 1;
        cur.active += 1;
      } else if (['INVITED', 'ACCEPTED', 'IN_PROGRESS'].includes(r.status)) {
        cur.active += 1;
      }
      reviewerWorkloadMap.set(r.reviewerId, cur);
    }

    const journalComparison = journals.map((j) => {
      const jMs = manuscripts.filter((m) => m.journalId === j.id);
      const jRev = reviewerAssignments.filter((r) => r.journalId === j.id);
      return {
        id: j.id,
        name: j.name,
        acronym: j.acronym,
        status: j.status,
        hasChiefEditor: assignedJournalIds.has(j.id),
        totalManuscripts: jMs.length,
        underReview: jMs.filter((m) => ['UNDER_REVIEW', 'REVIEWER_INVITED', 'RE_REVIEW'].includes(m.status)).length,
        decisionPending: jMs.filter((m) => ['DECISION_PENDING', 'REVIEWS_RECEIVED'].includes(m.status)).length,
        accepted: jMs.filter((m) => ['ACCEPTED', 'PRODUCTION'].includes(m.status)).length,
        rejected: jMs.filter((m) => m.status === 'REJECTED').length,
        overdueReviews: jRev.filter(
          (r) => r.status === 'OVERDUE' || (['INVITED', 'ACCEPTED', 'IN_PROGRESS'].includes(r.status) && r.deadline < now),
        ).length,
      };
    });

    return {
      filters: { from: from ?? null, to: to ?? null, journalId: journalId ?? null, status: status ?? null, articleType: articleType ?? null },
      kpis: {
        totalJournals: journals.length,
        activeJournals: journals.filter((j) => j.status === 'ACTIVE').length,
        draftJournals: journals.filter((j) => j.status === 'DRAFT').length,
        archivedJournals: journals.filter((j) => j.status === 'ARCHIVED').length,
        unassignedJournals: journals.filter((j) => !assignedJournalIds.has(j.id)).length,
        chiefEditors: roleUsers('CHIEF_EDITOR'),
        pendingInvitations,
        editorialBoardMembers: roleUsers('EDITORIAL_BOARD') + roleUsers('EDITOR') + roleUsers('MANAGING_EDITOR'),
        reviewers: roleUsers('REVIEWER'),
        authors: roleUsers('AUTHOR'),
        totalManuscripts: manuscripts.length,
        submitted: statusCounts['SUBMITTED'] ?? 0,
        underReview: (statusCounts['UNDER_REVIEW'] ?? 0) + (statusCounts['REVIEWER_INVITED'] ?? 0) + (statusCounts['RE_REVIEW'] ?? 0),
        decisionPending: (statusCounts['DECISION_PENDING'] ?? 0) + (statusCounts['REVIEWS_RECEIVED'] ?? 0),
        revisionRequested: statusCounts['REVISION_REQUESTED'] ?? 0,
        accepted: (statusCounts['ACCEPTED'] ?? 0) + (statusCounts['PRODUCTION'] ?? 0),
        rejected: statusCounts['REJECTED'] ?? 0,
        publishedArticles,
        overdueReviews,
        avgReviewTurnaroundDays,
        avgTimeToFirstDecisionDays,
        reviewAcceptanceRate,
      },
      submissionsTrend,
      statusDistribution: Object.entries(statusCounts)
        .map(([key, count]) => ({ status: key, count }))
        .sort((a, b) => b.count - a.count),
      journalComparison,
      editorWorkload: Array.from(editorWorkloadMap.values()).sort((a, b) => b.active - a.active),
      reviewerWorkload: Array.from(reviewerWorkloadMap.values()).sort((a, b) => b.active - a.active),
      metricDefinitions: {
        avgReviewTurnaroundDays: 'Average calendar days elapsed from reviewer invitation timestamp to submitted review report timestamp across completed reviews.',
        avgTimeToFirstDecisionDays: 'Average calendar days elapsed from manuscript submission timestamp to the earliest editorial decision recorded.',
        reviewAcceptanceRate: 'Percentage of responded reviewer invitations that were accepted (Accepted + In Progress + Submitted / Total Responded).',
      },
    };
  }

  @Get('analytics/drilldown')
  async drilldownManuscripts(
    @Query('journalId') journalId?: string,
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const fromDate = parseOptionalDate(from);
    const toDate = parseOptionalDate(to);
    if (toDate) toDate.setUTCHours(23, 59, 59, 999);

    const statusList = status
      ? (status.split(',').map((s) => s.trim()).filter(Boolean) as ManuscriptStatus[])
      : undefined;

    const rows = await this.prisma.manuscript.findMany({
      where: {
        ...(journalId ? { journalId } : {}),
        ...(statusList && statusList.length > 0 ? { status: { in: statusList } } : {}),
        ...(fromDate || toDate
          ? {
              createdAt: {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
              },
            }
          : {}),
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
      select: {
        id: true,
        manuscriptNumber: true,
        title: true,
        status: true,
        articleType: true,
        createdAt: true,
        submittedAt: true,
        journal: { select: { id: true, acronym: true, name: true } },
        author: { select: { fullName: true, email: true } },
        assignedEditor: { select: { fullName: true } },
      },
    });
    return {
      data: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
        submittedAt: r.submittedAt?.toISOString() ?? null,
      })),
    };
  }
}

// =========================================================
// JOURNAL-SCOPED ANALYTICS (SUPER_ADMIN OR ASSIGNED CHIEF_EDITOR)
// =========================================================

@Controller('journals')
export class JournalAnalyticsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(':journalId/analytics')
  async getJournalAnalytics(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    const isSuper = actor.roles.includes('SUPER_ADMIN');
    const isChief = actor.roles.includes('CHIEF_EDITOR');
    if (!isSuper && !isChief) {
      throw new ForbiddenException('Journal analytics are restricted to Super Admin and assigned Chief Editors.');
    }
    if (!isSuper) {
      assertJournalAccess(actor, journalId);
    }

    const journal = await this.prisma.journal.findFirst({
      where: { id: journalId, deletedAt: null },
      select: { id: true, name: true, acronym: true, status: true },
    });
    if (!journal) throw new NotFoundException('Journal not found.');

    const now = new Date();
    const [manuscripts, reviewerAssignments, teamCount, publishedArticles, decisions] = await Promise.all([
      this.prisma.manuscript.findMany({
        where: { journalId },
        select: { id: true, status: true, createdAt: true, submittedAt: true, assignedEditorId: true },
      }),
      this.prisma.reviewerAssignment.findMany({
        where: { journalId },
        select: { id: true, status: true, deadline: true, invitedAt: true, submittedAt: true },
      }),
      this.prisma.userJournalAssignment.count({
        where: { journalId, isActive: true, status: 'ACTIVE' },
      }),
      this.prisma.article.count({
        where: { journalId, status: 'PUBLISHED', deletedAt: null },
      }),
      this.prisma.editorialDecision.findMany({
        where: { manuscript: { journalId } },
        select: { manuscriptId: true, createdAt: true, manuscript: { select: { submittedAt: true, createdAt: true } } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const statusCounts: Record<string, number> = {};
    const monthlyMap = new Map<string, number>();
    for (const m of manuscripts) {
      statusCounts[m.status] = (statusCounts[m.status] ?? 0) + 1;
      const mk = monthKey(m.submittedAt ?? m.createdAt);
      monthlyMap.set(mk, (monthlyMap.get(mk) ?? 0) + 1);
    }

    const submissionsTrend: Array<{ month: string; count: number }> = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = monthKey(d);
      submissionsTrend.push({ month: key, count: monthlyMap.get(key) ?? 0 });
    }

    const completedReviews = reviewerAssignments.filter((r) => r.submittedAt);
    const avgReviewTurnaroundDays = completedReviews.length
      ? Number(
          (
            completedReviews.reduce(
              (acc, r) => acc + Math.max(0, r.submittedAt!.getTime() - r.invitedAt.getTime()) / 86_400_000,
              0,
            ) / completedReviews.length
          ).toFixed(1),
        )
      : null;

    const firstDecMap = new Map<string, number>();
    for (const d of decisions) {
      if (firstDecMap.has(d.manuscriptId)) continue;
      const start = d.manuscript.submittedAt ?? d.manuscript.createdAt;
      firstDecMap.set(d.manuscriptId, Math.max(0, (d.createdAt.getTime() - start.getTime()) / 86_400_000));
    }
    const decVals = Array.from(firstDecMap.values());
    const avgTimeToFirstDecisionDays = decVals.length
      ? Number((decVals.reduce((a, b) => a + b, 0) / decVals.length).toFixed(1))
      : null;

    const overdueReviews = reviewerAssignments.filter(
      (r) => r.status === 'OVERDUE' || (['INVITED', 'ACCEPTED', 'IN_PROGRESS'].includes(r.status) && r.deadline < now),
    ).length;

    return {
      journal,
      kpis: {
        totalManuscripts: manuscripts.length,
        underReview: (statusCounts['UNDER_REVIEW'] ?? 0) + (statusCounts['REVIEWER_INVITED'] ?? 0) + (statusCounts['RE_REVIEW'] ?? 0),
        decisionPending: (statusCounts['DECISION_PENDING'] ?? 0) + (statusCounts['REVIEWS_RECEIVED'] ?? 0),
        revisionRequested: statusCounts['REVISION_REQUESTED'] ?? 0,
        accepted: (statusCounts['ACCEPTED'] ?? 0) + (statusCounts['PRODUCTION'] ?? 0),
        rejected: statusCounts['REJECTED'] ?? 0,
        publishedArticles,
        teamMembers: teamCount,
        activeReviews: reviewerAssignments.filter((r) => ['INVITED', 'ACCEPTED', 'IN_PROGRESS'].includes(r.status)).length,
        overdueReviews,
        avgReviewTurnaroundDays,
        avgTimeToFirstDecisionDays,
      },
      submissionsTrend,
      statusDistribution: Object.entries(statusCounts)
        .map(([status, count]) => ({ status, count }))
        .sort((a, b) => b.count - a.count),
    };
  }
}
