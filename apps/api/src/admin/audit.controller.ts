import { Controller, Get, Query } from '@nestjs/common';
import { PERMISSIONS } from '@ijfma/shared-types';
import { RequirePermissions } from '../common/decorators';
import { parsePage } from '../common/query';
import { PrismaService } from '../prisma/prisma.module';

@Controller('admin/audit-logs')
@RequirePermissions(PERMISSIONS.AUDIT_READ)
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @Query('action') action?: string,
    @Query('resourceType') resourceType?: string,
    @Query('actorEmail') actorEmail?: string,
    @Query('outcome') outcome?: string,
    @Query('page') pageStr?: string,
    @Query('limit') limitStr?: string,
  ) {
    const { page, limit, skip } = parsePage(pageStr, limitStr, { defaultLimit: 30, maxLimit: 100 });
    const where: Record<string, unknown> = {};

    if (action && action.trim()) {
      where.action = { contains: action.trim(), mode: 'insensitive' };
    }
    if (resourceType && resourceType.trim()) {
      where.resourceType = resourceType.trim();
    }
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
      data: logs.map((l) => ({
        ...l,
        createdAt: l.createdAt.toISOString(),
      })),
      meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }
}
