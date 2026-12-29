import {
  BadRequestException,
  Body,
  Controller,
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
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { PERMISSIONS } from '@ijfma/shared-types';
import { adminSecurityUserUpdateSchema, securitySettingsSchema } from '@ijfma/validation';
import {
  CurrentAdmin,
  RequirePermissions,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { parsePage } from '../common/query';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { MailerService } from '../mailer/mailer.module';
import { AuthService } from '../auth/auth.service';
import { SuperAdminGuard } from '../auth/guards';

@Controller('admin/security')
@UseGuards(SuperAdminGuard)
@RequirePermissions(PERMISSIONS.ADMINS_MANAGE)
export class SecurityController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly mailer: MailerService,
  ) {}

  @Get('settings')
  async getSettings() {
    const s = await this.auth.getSecuritySettings();
    return {
      ...s,
      smtpConfigured: this.mailer.isConfigured(),
      updatedAt: s.updatedAt.toISOString(),
    };
  }

  @Patch('settings')
  async updateSettings(
    @Body(new ZodValidationPipe(securitySettingsSchema))
    body: Record<string, unknown>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const current = await this.auth.getSecuritySettings();
    const nextAllowEmailOtp =
      typeof body.allowEmailOtp === 'boolean' ? body.allowEmailOtp : current.allowEmailOtp;
    const nextAllowTotp =
      typeof body.allowTotp === 'boolean' ? body.allowTotp : current.allowTotp;
    const nextPolicy =
      typeof body.mfaPolicyMode === 'string' ? body.mfaPolicyMode : current.mfaPolicyMode;

    if (nextPolicy !== 'OPTIONAL' && !nextAllowEmailOtp && !nextAllowTotp) {
      throw new BadRequestException('At least one MFA method must remain enabled when MFA is required.');
    }

    if (!nextAllowEmailOtp) {
      const otpOnlyAdmins = await this.prisma.adminUser.count({
        where: { isActive: true, authenticationPolicy: 'EMAIL_OTP_ONLY' },
      });
      if (otpOnlyAdmins > 0) {
        throw new BadRequestException(
          'Email OTP cannot be disabled globally while passwordless EMAIL_OTP_ONLY Super Administrators exist.',
        );
      }
    }

    const updated = await this.prisma.authSecuritySettings.upsert({
      where: { id: 'default' },
      create: { id: 'default', ...(body as object) },
      update: body as object,
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'admin_security.settings_updated',
      resourceType: 'auth_security_settings',
      resourceId: 'default',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { updatedFields: Object.keys(body) },
    });

    return {
      ...updated,
      smtpConfigured: this.mailer.isConfigured(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  @Post('smtp/verify')
  @HttpCode(HttpStatus.OK)
  async verifySmtp(@CurrentAdmin() actor: RequestAdminContext, @Req() req: Request) {
    const result = await this.mailer.verifyConnection();
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'admin_security.smtp_verified',
      resourceType: 'smtp',
      outcome: result.ok ? 'SUCCESS' : 'FAILURE',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { ok: result.ok, error: result.error },
    });
    return {
      configured: this.mailer.isConfigured(),
      ...result,
    };
  }

  @Get('users')
  async listUsers() {
    const now = new Date();
    const users = await this.prisma.adminUser.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        username: true,
        fullName: true,
        isActive: true,
        emailVerified: true,
        emailVerifiedAt: true,
        accountStatus: true,
        preferredMfaMethod: true,
        mustChangePassword: true,
        requireMfaReenroll: true,
        failedLoginAttempts: true,
        lockedUntil: true,
        twoFactorEnabled: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: { include: { role: { select: { name: true } } } },
        mfaMethods: { select: { methodType: true, isEnabled: true, verifiedAt: true } },
        journalAssignments: { select: { journalId: true } },
        sessions: {
          where: { revokedAt: null, expiresAt: { gt: now } },
          select: { id: true },
        },
      },
    });

    return {
      data: users.map((u) => ({
        id: u.id,
        email: u.email,
        username: u.username,
        fullName: u.fullName,
        isActive: u.isActive,
        emailVerified: u.emailVerified,
        emailVerifiedAt: u.emailVerifiedAt?.toISOString() ?? null,
        accountStatus: u.accountStatus,
        preferredMfaMethod: u.preferredMfaMethod,
        mustChangePassword: u.mustChangePassword,
        requireMfaReenroll: u.requireMfaReenroll,
        failedLoginAttempts: u.failedLoginAttempts,
        lockedUntil: u.lockedUntil?.toISOString() ?? null,
        twoFactorEnabled: u.twoFactorEnabled,
        mfaMethods: u.mfaMethods.filter((m) => m.isEnabled).map((m) => m.methodType),
        activeSessionCount: u.sessions.length,
        assignedJournalCount: u.journalAssignments.length,
        roles: u.userRoles.map((ur) => ur.role.name),
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        createdAt: u.createdAt.toISOString(),
      })),
    };
  }

  @Patch('users/:id')
  async updateUserSecurity(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(adminSecurityUserUpdateSchema))
    body: {
      accountStatus?:
        | 'ACTIVE'
        | 'INVITED'
        | 'PENDING_VERIFICATION'
        | 'EMAIL_VERIFIED'
        | 'PENDING_APPROVAL'
        | 'SUSPENDED'
        | 'DEACTIVATED'
        | 'LOCKED'
        | 'RECOVERY_PENDING';
      emailVerified?: boolean;
      mustChangePassword?: boolean;
      requireMfaReenroll?: boolean;
      unlockAccount?: boolean;
      revokeSessions?: boolean;
      resetMfa?: boolean;
    },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const target = await this.prisma.adminUser.findUnique({
      where: { id },
      include: { userRoles: { include: { role: { select: { name: true } } } } },
    });
    if (!target) throw new NotFoundException('User not found');

    const willDisable = body.accountStatus !== undefined && body.accountStatus !== 'ACTIVE';

    if (target.isProtectedAccount) {
      if (
        willDisable ||
        body.emailVerified === false ||
        body.mustChangePassword === true ||
        body.requireMfaReenroll === true
      ) {
        throw new ForbiddenException(
          'Protected Super Administrator accounts cannot be deactivated, unverified, or forced into password rotation via ordinary security management.',
        );
      }
    }

    if (target.id === actor.id && willDisable) {
      throw new BadRequestException('You cannot suspend or deactivate your own account.');
    }

    const isTargetSuperAdmin = target.userRoles.some((ur) => ur.role.name === 'SUPER_ADMIN');
    if (isTargetSuperAdmin && willDisable) {
      const otherActiveSuperAdmins = await this.prisma.userRole.count({
        where: {
          role: { name: 'SUPER_ADMIN' },
          userId: { not: id },
          user: { isActive: true, accountStatus: 'ACTIVE' },
        },
      });
      if (otherActiveSuperAdmins < 1) {
        throw new BadRequestException('Cannot deactivate the last active Super Administrator.');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      const updateData: Record<string, unknown> = {};
      if (body.accountStatus !== undefined) {
        updateData.accountStatus = body.accountStatus;
        updateData.isActive = body.accountStatus === 'ACTIVE';
        if (body.accountStatus === 'ACTIVE') {
          updateData.failedLoginAttempts = 0;
          updateData.lockedUntil = null;
        }
      }
      if (body.emailVerified !== undefined) {
        updateData.emailVerified = body.emailVerified;
        updateData.emailVerifiedAt = body.emailVerified ? new Date() : null;
      }
      if (body.mustChangePassword !== undefined) {
        updateData.mustChangePassword = body.mustChangePassword;
      }
      if (body.requireMfaReenroll !== undefined) {
        updateData.requireMfaReenroll = body.requireMfaReenroll;
      }
      if (body.unlockAccount) {
        updateData.failedLoginAttempts = 0;
        updateData.lockedUntil = null;
        if (target.accountStatus === 'LOCKED') {
          updateData.accountStatus = 'ACTIVE';
          updateData.isActive = true;
        }
      }
      if (body.resetMfa) {
        updateData.twoFactorEnabled = false;
        updateData.twoFactorSecretEnc = null;
        if (target.authenticationPolicy !== 'EMAIL_OTP_ONLY') {
          updateData.requireMfaReenroll = true;
        }
        await tx.mfaMethod.deleteMany({ where: { userId: id } });
        await tx.recoveryCode.deleteMany({ where: { userId: id } });
      }
      if (Object.keys(updateData).length > 0) {
        await tx.adminUser.update({ where: { id }, data: updateData });
      }
      if (body.revokeSessions || body.resetMfa || willDisable) {
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.authenticationChallenge.updateMany({
          where: { userId: id, consumedAt: null },
          data: { consumedAt: new Date() },
        });
      }
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'admin_security.user_updated',
      resourceType: 'admin_user',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { targetEmail: target.email, changes: Object.keys(body) },
    });

    return { id, updated: true };
  }

  @Get('audit-logs')
  @RequirePermissions(PERMISSIONS.AUDIT_READ)
  async authAuditLogs(
    @Query('outcome') outcome?: string,
    @Query('actorEmail') actorEmail?: string,
    @Query('page') pageStr?: string,
    @Query('limit') limitStr?: string,
  ) {
    const { page, limit, skip } = parsePage(pageStr, limitStr, { defaultLimit: 30, maxLimit: 100 });
    const where: Record<string, unknown> = {
      OR: [{ action: { startsWith: 'auth.' } }, { action: { startsWith: 'admin_security.' } }],
    };
    if (actorEmail && actorEmail.trim()) {
      where.actorEmail = { contains: actorEmail.trim(), mode: 'insensitive' };
    }
    if (outcome === 'SUCCESS' || outcome === 'FAILURE' || outcome === 'DENIED') {
      where.outcome = outcome;
    }

    const [total, logs] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    return {
      data: logs.map((l) => ({ ...l, createdAt: l.createdAt.toISOString() })),
      meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }
}
