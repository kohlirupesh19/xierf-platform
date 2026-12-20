import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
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
        fullName: true,
        isActive: true,
        twoFactorEnabled: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: {
          include: { role: { select: { name: true, displayName: true } } },
        },
      },
    });
    return {
      data: users.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        isActive: u.isActive,
        twoFactorEnabled: u.twoFactorEnabled,
        lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        createdAt: u.createdAt.toISOString(),
        roles: u.userRoles.map((ur) => ur.role.name),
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
    body: { email: string; fullName: string; password: string; roles: string[] },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.adminUser.findUnique({ where: { email: body.email } });
    if (existing) throw new ConflictException('An administrator with this email already exists');

    const roles = await this.prisma.role.findMany({ where: { name: { in: body.roles } } });
    if (roles.length !== body.roles.length) {
      throw new BadRequestException('One or more specified roles do not exist');
    }

    const passwordHash = await this.auth.hashPassword(body.password);
    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.adminUser.create({
        data: {
          email: body.email,
          fullName: body.fullName,
          passwordHash,
          isActive: true,
        },
      });
      await tx.userRole.createMany({
        data: roles.map((r) => ({ userId: user.id, roleId: r.id })),
      });
      return user;
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'admin_user.created',
      resourceType: 'admin_user',
      resourceId: created.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { email: created.email, roles: body.roles },
    });

    return {
      id: created.id,
      email: created.email,
      fullName: created.fullName,
      isActive: created.isActive,
      roles: body.roles,
    };
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAdminUserSchema))
    body: { fullName?: string; isActive?: boolean; roles?: string[] },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const target = await this.prisma.adminUser.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('Administrator not found');

    if (target.id === actor.id && body.isActive === false) {
      throw new BadRequestException('You cannot deactivate your own account');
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

    await this.prisma.$transaction(async (tx) => {
      await tx.userJournalAssignment.deleteMany({ where: { userId: id } });
      if (uniqueIds.length > 0) {
        await tx.userJournalAssignment.createMany({
          data: uniqueIds.map((journalId) => ({ userId: id, journalId })),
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
