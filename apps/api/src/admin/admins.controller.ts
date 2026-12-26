import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { z } from 'zod';
import type { Request } from 'express';
import { PERMISSIONS } from '@ijfma/shared-types';
import { createAdminUserSchema, updateAdminUserSchema } from '@ijfma/validation';
import {
  CurrentAdmin,
  RequirePermissions,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { AuthService } from '../auth/auth.service';

@Controller('admin/users')
@RequirePermissions(PERMISSIONS.ADMINS_MANAGE)
export class AdminsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list() {
    const users = await this.prisma.adminUser.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        username: true,
        fullName: true,
        authenticationPolicy: true,
        isProtectedAccount: true,
        isActive: true,
        emailVerified: true,
        accountStatus: true,
        twoFactorEnabled: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: {
          include: { role: { select: { name: true, displayName: true } } },
        },
        journalAssignments: {
          where: { isActive: true, status: 'ACTIVE' },
          select: {
            journalId: true,
            journal: { select: { id: true, acronym: true, name: true } },
          },
        },
      },
    });
    return {
      data: users.map((u) => ({
        id: u.id,
        email: u.email,
        username: u.username,
        fullName: u.fullName,
        authenticationPolicy: u.authenticationPolicy,
        isProtectedAccount: u.isProtectedAccount,
        isActive: u.isActive,
        emailVerified: u.emailVerified,
        accountStatus: u.accountStatus,
        twoFactorEnabled: u.twoFactorEnabled,
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        createdAt: u.createdAt.toISOString(),
        roles: u.userRoles.map((ur) => ur.role.name),
        assignedJournalCount: u.journalAssignments.length,
        assignedJournals: u.journalAssignments.map((ja) => ja.journal),
      })),
    };
  }

  @Get('roles')
  async listRoles() {
    const roles = await this.prisma.role.findMany({
      orderBy: { name: 'asc' },
      include: {
        rolePermissions: { include: { permission: { select: { code: true, description: true } } } },
      },
    });
    return {
      data: roles.map((r) => ({
        id: r.id,
        name: r.name,
        displayName: r.displayName,
        description: r.description,
        permissions: r.rolePermissions.map((rp) => rp.permission),
      })),
    };
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(createAdminUserSchema))
    body: {
      email: string;
      username?: string | null;
      fullName: string;
      password: string;
      roles: string[];
      journalIds?: string[];
      emailVerified?: boolean;
      sendVerificationEmail?: boolean;
    },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    if (body.roles.includes('SUPER_ADMIN')) {
      throw new ForbiddenException(
        'Additional Super Administrator accounts cannot be created via the ordinary user-management API.',
      );
    }

    const isJournalScoped = body.roles.some((r) =>
      ['CHIEF_EDITOR', 'EDITORIAL_BOARD', 'REVIEWER', 'EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'].includes(r),
    );
    const uniqueJournalIds = Array.from(new Set(body.journalIds ?? []));
    if (isJournalScoped && uniqueJournalIds.length === 0) {
      throw new BadRequestException('Select at least one journal for this journal-specific role.');
    }
    if (uniqueJournalIds.length > 0) {
      const foundJournals = await this.prisma.journal.findMany({
        where: { id: { in: uniqueJournalIds }, deletedAt: null },
        select: { id: true },
      });
      if (foundJournals.length !== uniqueJournalIds.length) {
        throw new BadRequestException('One or more selected journals could not be found.');
      }
    }

    const existing = await this.prisma.adminUser.findUnique({ where: { email: body.email } });
    if (existing) throw new ConflictException('An administrator with this email already exists');

    if (body.username) {
      const existingUsername = await this.prisma.adminUser.findUnique({
        where: { username: body.username },
      });
      if (existingUsername) throw new ConflictException('That username is already taken');
    }

    const roles = await this.prisma.role.findMany({ where: { name: { in: body.roles } } });
    if (roles.length !== body.roles.length) {
      throw new BadRequestException('One or more specified roles do not exist');
    }

    const verified = body.emailVerified === true;
    const passwordHash = await this.auth.hashPassword(body.password);
    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.adminUser.create({
        data: {
          email: body.email,
          username: body.username || null,
          fullName: body.fullName,
          passwordHash,
          isActive: true,
          emailVerified: verified,
          emailVerifiedAt: verified ? new Date() : null,
          accountStatus: verified ? 'ACTIVE' : 'PENDING_VERIFICATION',
          ...(body.roles.includes('REVIEWER') ? { isReviewerEligible: true, reviewerAvailable: true } : {}),
        },
      });
      await tx.userRole.createMany({
        data: roles.map((r) => ({ userId: user.id, roleId: r.id })),
      });
      if (uniqueJournalIds.length > 0) {
        const primaryRoleId = roles[0]?.id ?? null;
        await tx.userJournalAssignment.createMany({
          data: uniqueJournalIds.map((journalId) => ({
            userId: user.id,
            journalId,
            roleId: primaryRoleId,
            designation: roles[0]?.displayName ?? null,
            isActive: true,
            status: 'ACTIVE',
            assignedById: actor.id,
          })),
        });
      }
      return user;
    });

    if (!verified && body.sendVerificationEmail !== false) {
      await this.auth
        .sendEmailVerification(created.email, {
          ipAddress: getClientIp(req),
          userAgent: req.headers['user-agent'] ?? null,
        })
        .catch(() => undefined);
    }

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'admin_user.created',
      resourceType: 'admin_user',
      resourceId: created.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { email: created.email, roles: body.roles, emailVerified: verified },
    });

    return {
      id: created.id,
      email: created.email,
      username: created.username,
      fullName: created.fullName,
      isActive: created.isActive,
      emailVerified: created.emailVerified,
      accountStatus: created.accountStatus,
      roles: body.roles,
      journalIds: uniqueJournalIds,
    };
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAdminUserSchema))
    body: { fullName?: string; isActive?: boolean; accountStatus?: string; roles?: string[] },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const target = await this.prisma.adminUser.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('Administrator not found');

    if (target.isProtectedAccount) {
      if (body.isActive === false || body.accountStatus === 'SUSPENDED') {
        throw new ForbiddenException('Protected Super Administrator accounts cannot be suspended via ordinary user management.');
      }
      if (body.roles && !body.roles.includes('SUPER_ADMIN')) {
        throw new ForbiddenException('Protected Super Administrator role cannot be removed via ordinary user management.');
      }
    }
    if (body.roles?.includes('SUPER_ADMIN') && !target.isProtectedAccount) {
      const hasExistingSa = await this.prisma.userRole.findFirst({
        where: { userId: id, role: { name: 'SUPER_ADMIN' } },
      });
      if (!hasExistingSa) {
        throw new ForbiddenException('Arbitrary promotion to SUPER_ADMIN is disabled.');
      }
    }

    if (target.id === actor.id && body.isActive === false) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    const targetRoles = await this.prisma.userRole.findMany({
      where: { userId: id },
      include: { role: { select: { name: true } } },
    });
    const isTargetSuperAdmin = targetRoles.some((ur) => ur.role.name === 'SUPER_ADMIN');
    if (isTargetSuperAdmin && (body.isActive === false || body.accountStatus === 'SUSPENDED')) {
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
      await tx.adminUser.update({
        where: { id },
        data: {
          ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
          ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        },
      });

      if (body.roles) {
        const roles = await tx.role.findMany({ where: { name: { in: body.roles } } });
        if (roles.length !== body.roles.length) {
          throw new BadRequestException('One or more roles are invalid');
        }
        if (target.id === actor.id && !body.roles.includes('SUPER_ADMIN')) {
          throw new BadRequestException('You cannot remove your own SUPER_ADMIN role');
        }
        await tx.userRole.deleteMany({ where: { userId: id } });
        await tx.userRole.createMany({
          data: roles.map((r) => ({ userId: id, roleId: r.id })),
        });
      }

      if (body.isActive === false) {
        await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      }
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: body.roles ? 'admin_user.role_modified' : 'admin_user.updated',
      resourceType: 'admin_user',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { updatedFields: Object.keys(body), roles: body.roles, isActive: body.isActive },
    });

    return { id, updated: true };
  }

  @Get(':id/journals')
  async getJournalAssignments(@Param('id') id: string) {
    const user = await this.prisma.adminUser.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        journalAssignments: {
          where: { isActive: true, status: 'ACTIVE' },
          include: {
            journal: {
              select: { id: true, name: true, acronym: true, slug: true, status: true },
            },
          },
        },
      },
    });
    if (!user) throw new NotFoundException('Administrator not found');
    return {
      userId: user.id,
      email: user.email,
      journalIds: user.journalAssignments.map((a) => a.journalId),
      journals: user.journalAssignments.map((a) => a.journal),
    };
  }

  @Put(':id/journals')
  async setJournalAssignments(
    @Param('id') id: string,
    @Body(
      new ZodValidationPipe(
        z.object({
          journalIds: z.array(z.string().uuid()).max(200),
        }),
      ),
    )
    body: { journalIds: string[] },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const user = await this.prisma.adminUser.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Administrator not found');

    const uniqueIds = Array.from(new Set(body.journalIds));
    if (uniqueIds.length > 0) {
      const existingJournals = await this.prisma.journal.findMany({
        where: { id: { in: uniqueIds }, deletedAt: null },
        select: { id: true },
      });
      if (existingJournals.length !== uniqueIds.length) {
        throw new BadRequestException('One or more specified journals do not exist');
      }
    }

    const userRoles = await this.prisma.userRole.findMany({
      where: { userId: id },
      include: { role: { select: { id: true, name: true, displayName: true } } },
    });
    const primaryRole = userRoles[0]?.role ?? null;

    await this.prisma.$transaction(async (tx) => {
      // End unselected assignments while preserving history
      await tx.userJournalAssignment.updateMany({
        where: {
          userId: id,
          isActive: true,
          ...(uniqueIds.length > 0 ? { journalId: { notIn: uniqueIds } } : {}),
        },
        data: {
          isActive: false,
          status: 'ENDED',
          appointmentEnd: new Date(),
          revokedReason: 'Removed via User & Accounts journal access settings',
        },
      });
      // Upsert selected journal assignments as active
      for (const journalId of uniqueIds) {
        await tx.userJournalAssignment.upsert({
          where: { userId_journalId: { userId: id, journalId } },
          create: {
            userId: id,
            journalId,
            roleId: primaryRole?.id ?? null,
            designation: primaryRole?.displayName ?? null,
            isActive: true,
            status: 'ACTIVE',
            assignedById: actor.id,
          },
          update: {
            isActive: true,
            status: 'ACTIVE',
            replacedAt: null,
            revokedReason: null,
            ...(primaryRole ? { roleId: primaryRole.id } : {}),
          },
        });
      }
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'admin_user.journals_assigned',
      resourceType: 'admin_user',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { journalIds: uniqueIds },
    });

    return { userId: id, journalIds: uniqueIds };
  }
}
