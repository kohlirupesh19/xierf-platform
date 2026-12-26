import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { WorkspaceOption } from '@ijfma/shared-types';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { MailerService } from '../mailer/mailer.module';
import {
  generateNumericOtp,
  generateOpaqueToken,
  hashOtp,
  sha256Hex,
  verifyOtpHash,
} from '../common/security';
import type { RequestAdminContext } from '../common/decorators';
import { AuthService, type RequestMeta } from './auth.service';

export function computeAuthorizedWorkspaces(roles: string[]): WorkspaceOption[] {
  const out: WorkspaceOption[] = [];
  const has = (...names: string[]) => names.some((n) => roles.includes(n));

  if (has('SUPER_ADMIN')) {
    out.push({
      key: 'platform-admin',
      label: 'Platform Admin',
      href: '/platform-admin',
      description: 'Global platform governance, journals, users, security & email delivery.',
    });
  }
  if (has('SUPER_ADMIN', 'PUBLISHER_ADMIN', 'JOURNAL_ADMIN', 'CONTENT_ADMIN', 'CONTENT_EDITOR', 'READ_ONLY_AUDITOR')) {
    out.push({
      key: 'cms',
      label: 'Publishing & CMS',
      href: '/',
      description: 'Website content, journals builder, volumes, issues, articles & media.',
    });
  }
  if (has('SUPER_ADMIN', 'CHIEF_EDITOR')) {
    out.push({
      key: 'editorial',
      label: 'Chief Editor',
      href: '/editorial',
      description: 'Journal governance, board appointments, delegations, assignments & decisions.',
    });
  }
  if (has('SUPER_ADMIN', 'CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD')) {
    out.push({
      key: 'board',
      label: 'Editorial Board',
      href: '/board',
      description: 'Assigned manuscripts, screening, reviewer invitations & recommendations.',
    });
  }
  if (has('REVIEWER')) {
    out.push({
      key: 'reviewer',
      label: 'Reviewer Workspace',
      href: '/reviewer',
      description: 'Assigned review invitations, manuscripts & review reports only.',
    });
  }
  if (has('AUTHOR')) {
    out.push({
      key: 'author',
      label: 'Author Workspace',
      href: '/author',
      description: 'Submit manuscripts, upload revisions & view editorial decisions.',
    });
  }
  return out;
}

export function getDefaultHomeForRoles(roles: string[]): string {
  if (roles.includes('SUPER_ADMIN')) return '/platform-admin';
  if (roles.includes('CHIEF_EDITOR')) return '/editorial';
  if (roles.includes('MANAGING_EDITOR') || roles.includes('EDITOR') || roles.includes('EDITORIAL_BOARD')) return '/board';
  if (roles.includes('PUBLISHER_ADMIN') || roles.includes('JOURNAL_ADMIN') || roles.includes('CONTENT_ADMIN') || roles.includes('CONTENT_EDITOR') || roles.includes('READ_ONLY_AUDITOR')) {
    return '/';
  }
  if (roles.includes('REVIEWER')) return '/reviewer';
  if (roles.includes('AUTHOR')) return '/author';
  return '/';
}

@Injectable()
export class PortalAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly mailer: MailerService,
  ) {}

  private getKey(): string {
    return this.config.get<string>('ENCRYPTION_KEY') || 'dev-only-insecure-key-do-not-use-in-production-ijfma';
  }

  /**
   * Controlled self-registration — strictly restricted to AUTHOR and REVIEWER.
   * Privileged roles (SUPER_ADMIN, CHIEF_EDITOR, EDITOR, etc.) can NEVER be self-registered.
   */
  async selfRegister(
    input: {
      role: 'AUTHOR' | 'REVIEWER';
      fullName: string;
      email: string;
      username?: string | null;
      password: string;
      institution?: string | null;
      department?: string | null;
      country?: string | null;
      researchInterests?: string[];
      subjectAreas?: string[];
      orcid?: string | null;
      termsAccepted: true;
    },
    meta: RequestMeta,
  ) {
    if (input.role !== 'AUTHOR' && input.role !== 'REVIEWER') {
      throw new ForbiddenException('Self-registration is restricted to Author and Reviewer accounts.');
    }

    const email = input.email.trim().toLowerCase();
    const existing = await this.prisma.adminUser.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('An account with this email address already exists.');
    }
    if (input.username) {
      const taken = await this.prisma.adminUser.findUnique({ where: { username: input.username.trim().toLowerCase() } });
      if (taken) throw new ConflictException('That username is already taken.');
    }

    const role = await this.prisma.role.findUnique({ where: { name: input.role } });
    if (!role) throw new ServiceUnavailableException(`Role ${input.role} is not configured.`);

    const passwordHash = await this.auth.hashPassword(input.password);
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.adminUser.create({
        data: {
          email,
          username: input.username?.trim().toLowerCase() || null,
          fullName: input.fullName.trim(),
          passwordHash,
          isActive: true,
          emailVerified: false,
          accountStatus: 'PENDING_VERIFICATION',
          approvalStatus: 'APPROVED',
          institution: input.institution?.trim() || null,
          department: input.department?.trim() || null,
          country: input.country?.trim() || null,
          researchInterests: input.researchInterests ?? [],
          subjectAreas: input.subjectAreas ?? [],
          orcid: input.orcid?.trim() || null,
          isReviewerEligible: input.role === 'REVIEWER',
          reviewerAvailable: input.role === 'REVIEWER',
          termsAcceptedAt: new Date(),
        },
      });
      await tx.userRole.create({ data: { userId: created.id, roleId: role.id } });
      return created;
    });

    // Send email verification OTP via the single existing MailerService
    let verificationEmailSent = false;
    if (this.mailer.isConfigured()) {
      await this.auth.sendEmailVerification(email, meta).then(() => {
        verificationEmailSent = true;
      }).catch(() => undefined);
    }

    await this.audit.log({
      actorId: user.id,
      actorEmail: email,
      action: 'auth.self_registered',
      resourceType: 'admin_user',
      resourceId: user.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { role: input.role, verificationEmailSent },
    });

    return {
      registered: true,
      email,
      role: input.role,
      requiresEmailVerification: true,
      verificationEmailSent,
      message: verificationEmailSent
        ? 'Account created. Enter the 6-digit verification code sent to your email to activate your account.'
        : 'Account created. Email verification is required before sign-in (SMTP delivery is currently unavailable).',
    };
  }

  async previewInvitation(rawToken: string) {
    if (!rawToken || rawToken.length < 24) {
      throw new BadRequestException('Invalid invitation token.');
    }
    const inv = await this.prisma.userInvitation.findUnique({
      where: { tokenHash: sha256Hex(rawToken) },
      include: { journal: { select: { id: true, name: true, acronym: true, slug: true } } },
    });
    if (!inv || inv.revokedAt || inv.acceptedAt || inv.expiresAt <= new Date()) {
      throw new NotFoundException('Invitation link is invalid, expired, or has already been used.');
    }
    const targetJournalIds = Array.from(
      new Set([
        ...(inv.journalIds ?? []),
        ...(inv.journalId ? [inv.journalId] : []),
      ]),
    );
    const journals =
      targetJournalIds.length > 0
        ? await this.prisma.journal.findMany({
            where: { id: { in: targetJournalIds }, deletedAt: null },
            select: { id: true, name: true, acronym: true, slug: true },
            orderBy: { name: 'asc' },
          })
        : [];
    const existingUser = await this.prisma.adminUser.findUnique({
      where: { email: inv.email },
      select: { id: true, authenticationPolicy: true },
    });
    return {
      email: inv.email,
      fullName: inv.fullName,
      roleName: inv.roleName,
      designation: inv.designation,
      journal: journals[0] ?? inv.journal,
      journals,
      message: inv.message,
      expiresAt: inv.expiresAt.toISOString(),
      existingAccount: Boolean(existingUser),
    };
  }

  async acceptInvitation(
    input: {
      token: string;
      password?: string | null;
      username?: string | null;
      institution?: string | null;
      country?: string | null;
      orcid?: string | null;
    },
    meta: RequestMeta,
  ) {
    const tokenHash = sha256Hex(input.token);
    const inv = await this.prisma.userInvitation.findUnique({
      where: { tokenHash },
      include: { journal: { select: { id: true, name: true, acronym: true } } },
    });
    if (!inv || inv.revokedAt || inv.acceptedAt || inv.expiresAt <= new Date()) {
      throw new BadRequestException('Invitation link is invalid, expired, or has already been used.');
    }
    const role = await this.prisma.role.findUnique({ where: { name: inv.roleName } });
    if (!role) throw new BadRequestException('Invited role no longer exists.');

    const existingUser = await this.prisma.adminUser.findUnique({ where: { email: inv.email } });
    if (!existingUser && (!input.password || input.password.length < 10)) {
      throw new BadRequestException('A strong password (at least 10 characters) is required to activate your account.');
    }
    const passwordHash = !existingUser && input.password
      ? await this.auth.hashPassword(input.password)
      : null;

    const targetJournalIds = Array.from(
      new Set([
        ...(inv.journalIds ?? []),
        ...(inv.journalId ? [inv.journalId] : []),
      ]),
    );
    const targetJournals =
      targetJournalIds.length > 0
        ? await this.prisma.journal.findMany({
            where: { id: { in: targetJournalIds }, deletedAt: null },
            select: { id: true, name: true, acronym: true },
          })
        : [];

    const user = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.userInvitation.updateMany({
        where: { id: inv.id, acceptedAt: null, revokedAt: null },
        data: { acceptedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new BadRequestException('Invitation was already accepted.');
      }

      const targetUser = existingUser
        ? await tx.adminUser.update({
            where: { id: existingUser.id },
            data: {
              emailVerified: true,
              emailVerifiedAt: existingUser.emailVerifiedAt ?? new Date(),
              accountStatus: 'ACTIVE',
              isActive: true,
              ...(inv.roleName === 'REVIEWER' ? { isReviewerEligible: true } : {}),
            },
          })
        : await tx.adminUser.create({
            data: {
              email: inv.email,
              username: input.username?.trim().toLowerCase() || null,
              fullName: inv.fullName,
              passwordHash: passwordHash!,
              isActive: true,
              emailVerified: true,
              emailVerifiedAt: new Date(),
              accountStatus: 'ACTIVE',
              approvalStatus: 'APPROVED',
              institution: input.institution?.trim() || null,
              country: input.country?.trim() || null,
              orcid: input.orcid?.trim() || null,
              isReviewerEligible: inv.roleName === 'REVIEWER',
              reviewerAvailable: inv.roleName === 'REVIEWER',
              termsAcceptedAt: new Date(),
            },
          });

      await tx.userRole.upsert({
        where: { userId_roleId: { userId: targetUser.id, roleId: role.id } },
        create: { userId: targetUser.id, roleId: role.id },
        update: {},
      });

      for (const jId of targetJournalIds) {
        await tx.userJournalAssignment.upsert({
          where: { userId_journalId: { userId: targetUser.id, journalId: jId } },
          create: {
            userId: targetUser.id,
            journalId: jId,
            roleId: role.id,
            designation: inv.designation ?? null,
            expertise: inv.expertise ?? [],
            permissionsOverride: inv.permissionsOverride ?? undefined,
            appointmentStart: inv.appointmentStart ?? new Date(),
            appointmentEnd: inv.appointmentEnd ?? null,
            isActive: true,
            status: 'ACTIVE',
            assignedById: inv.invitedById,
            notes: inv.notes ?? null,
          },
          update: {
            roleId: role.id,
            ...(inv.designation ? { designation: inv.designation } : {}),
            ...(inv.expertise?.length ? { expertise: inv.expertise } : {}),
            permissionsOverride: inv.permissionsOverride ?? undefined,
            ...(inv.appointmentStart ? { appointmentStart: inv.appointmentStart } : {}),
            ...(inv.appointmentEnd !== undefined ? { appointmentEnd: inv.appointmentEnd } : {}),
            isActive: true,
            status: 'ACTIVE',
            replacedAt: null,
            replacedById: null,
            revokedReason: null,
            ...(inv.notes ? { notes: inv.notes } : {}),
          },
        });
      }

      // If this invitation was sent specifically for a manuscript review, bind ReviewerAssignment automatically!
      if (inv.roleName === 'REVIEWER' && inv.manuscriptId && inv.journalId) {
        const deadline = new Date(Date.now() + (inv.deadlineDays ?? 14) * 24 * 60 * 60 * 1000);
        await tx.reviewerAssignment.upsert({
          where: { manuscriptId_reviewerId: { manuscriptId: inv.manuscriptId, reviewerId: targetUser.id } },
          create: {
            manuscriptId: inv.manuscriptId,
            journalId: inv.journalId,
            reviewerId: targetUser.id,
            invitedById: inv.invitedById,
            status: 'INVITED',
            deadline,
          },
          update: {},
        });
      }

      const journalNames = targetJournals.map((j) => j.acronym).join(', ');
      await tx.inAppNotification.create({
        data: {
          userId: targetUser.id,
          journalId: targetJournalIds[0] ?? inv.journalId,
          title: `Role Activated: ${role.displayName}`,
          message: journalNames
            ? `Your ${role.displayName} role for ${journalNames} is now active.`
            : `Your ${role.displayName} account is now active.`,
          linkUrl: getDefaultHomeForRoles([inv.roleName]),
        },
      });

      return targetUser;
    });

    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      action: 'auth.invitation_accepted',
      resourceType: 'user_invitation',
      resourceId: inv.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { roleName: inv.roleName, journalId: inv.journalId, journalIds: targetJournalIds },
    });

    return {
      accepted: true,
      email: user.email,
      roleName: inv.roleName,
      journals: targetJournals,
      redirectHint: getDefaultHomeForRoles([inv.roleName]),
      message: existingUser
        ? `Your ${role.displayName} assignment has been activated on your existing account. You can sign in using your existing credentials.`
        : 'Account activated successfully. You can now sign in with your credentials and verify via OTP.',
    };
  }

  // --- Email-verified Username Recovery (zero enumeration!) ---

  async requestUsernameRecovery(email: string, meta: RequestMeta) {
    const normalized = email.trim().toLowerCase();
    const user = await this.prisma.adminUser.findUnique({ where: { email: normalized } });

    if (user && user.isActive && user.accountStatus !== 'SUSPENDED') {
      const otpCode = generateNumericOtp(6);
      const tokenId = generateOpaqueToken(20);
      await this.prisma.emailVerificationToken.updateMany({
        where: { userId: user.id, purpose: 'USERNAME_RECOVERY', verifiedAt: null },
        data: { verifiedAt: new Date(0) },
      });
      const rec = await this.prisma.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash: sha256Hex(tokenId),
          otpHash: 'pending',
          purpose: 'USERNAME_RECOVERY',
          emailSnapshot: user.email,
          expiresAt: new Date(Date.now() + 10 * 60_000),
          lastSentAt: new Date(),
        },
      });
      await this.prisma.emailVerificationToken.update({
        where: { id: rec.id },
        data: { otpHash: hashOtp(otpCode, rec.id, this.getKey()) },
      });
      if (this.mailer.isConfigured()) {
        await this.mailer.sendUsernameRecovery(user.email, {
          userName: user.fullName,
          otpCode,
          expiryMinutes: 10,
        });
      }
      await this.audit.log({
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.username_recovery_requested',
        resourceType: 'admin_user',
        resourceId: user.id,
        outcome: 'SUCCESS',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
    }

    return {
      message: 'If an active account exists for that email address, a 6-digit verification code has been sent.',
    };
  }

  async verifyUsernameRecovery(email: string, code: string, meta: RequestMeta) {
    const normalized = email.trim().toLowerCase();
    const user = await this.prisma.adminUser.findUnique({ where: { email: normalized } });
    if (!user) throw new BadRequestException('Invalid verification code or email address.');

    const rec = await this.prisma.emailVerificationToken.findFirst({
      where: { userId: user.id, purpose: 'USERNAME_RECOVERY', verifiedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!rec || rec.expiresAt <= new Date()) {
      throw new BadRequestException('Verification code expired or not found.');
    }
    if (rec.attempts >= rec.maxAttempts) {
      throw new HttpException('Maximum attempts reached. Request a new code.', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (!verifyOtpHash(code, rec.id, rec.otpHash, this.getKey())) {
      await this.prisma.emailVerificationToken.update({
        where: { id: rec.id },
        data: { attempts: rec.attempts + 1 },
      });
      throw new BadRequestException('Invalid verification code.');
    }

    await this.prisma.emailVerificationToken.update({
      where: { id: rec.id },
      data: { verifiedAt: new Date() },
    });

    if (this.mailer.isConfigured()) {
      void this.mailer.sendUsernameRecovery(user.email, {
        userName: user.fullName,
        username: user.username || user.email,
      }).catch(() => undefined);
    }

    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      action: 'auth.username_recovered',
      resourceType: 'admin_user',
      resourceId: user.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      verified: true,
      message: 'Verification complete. Your registered username has been sent to your email address.',
    };
  }

  async getMyWorkspaces(admin: RequestAdminContext) {
    const assignments = await this.prisma.userJournalAssignment.findMany({
      where: { userId: admin.id, isActive: true, status: 'ACTIVE' },
      include: {
        journal: { select: { id: true, name: true, acronym: true, slug: true, status: true } },
        role: { select: { name: true, displayName: true } },
      },
    });
    return {
      defaultHome: getDefaultHomeForRoles(admin.roles),
      workspaces: computeAuthorizedWorkspaces(admin.roles),
      journalAssignments: assignments.map((a) => ({
        journalId: a.journalId,
        journal: a.journal,
        roleName: a.role?.name ?? null,
        roleDisplayName: a.role?.displayName ?? null,
        permissionsOverride: a.permissionsOverride,
      })),
    };
  }

  async getMyProfile(admin: RequestAdminContext) {
    const u = await this.prisma.adminUser.findUniqueOrThrow({
      where: { id: admin.id },
      select: {
        id: true,
        email: true,
        username: true,
        fullName: true,
        institution: true,
        department: true,
        country: true,
        biography: true,
        researchInterests: true,
        subjectAreas: true,
        orcid: true,
        isReviewerEligible: true,
        reviewerAvailable: true,
        maxActiveReviews: true,
        emailVerified: true,
        accountStatus: true,
        approvalStatus: true,
      },
    });
    return u;
  }

  async updateMyProfile(
    admin: RequestAdminContext,
    body: {
      fullName?: string;
      institution?: string | null;
      department?: string | null;
      country?: string | null;
      biography?: string | null;
      researchInterests?: string[];
      subjectAreas?: string[];
      orcid?: string | null;
      reviewerAvailable?: boolean;
      maxActiveReviews?: number;
    },
  ) {
    const updated = await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: body,
      select: {
        id: true,
        email: true,
        username: true,
        fullName: true,
        institution: true,
        department: true,
        country: true,
        biography: true,
        researchInterests: true,
        subjectAreas: true,
        orcid: true,
        reviewerAvailable: true,
        maxActiveReviews: true,
      },
    });
    return updated;
  }

  async listMyNotifications(admin: RequestAdminContext) {
    const data = await this.prisma.inAppNotification.findMany({
      where: { userId: admin.id },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
    const unreadCount = data.filter((n) => !n.isRead).length;
    return {
      unreadCount,
      data: data.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() })),
    };
  }

  async markNotificationRead(admin: RequestAdminContext, id: string) {
    await this.prisma.inAppNotification.updateMany({
      where: { id, userId: admin.id },
      data: { isRead: true },
    });
    return { ok: true };
  }
}
