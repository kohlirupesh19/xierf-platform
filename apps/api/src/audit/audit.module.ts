import { Global, Injectable, Logger, Module } from '@nestjs/common';
import type { AuditOutcome, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.module';
import { redactSensitiveMetadata } from '../common/security';

export interface AuditLogInput {
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  outcome?: AuditOutcome;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditLogInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: input.actorId ?? null,
          actorEmail: input.actorEmail ?? null,
          action: input.action,
          resourceType: input.resourceType,
          resourceId: input.resourceId ?? null,
          outcome: input.outcome ?? 'SUCCESS',
          ipAddress: input.ipAddress ?? null,
          userAgent: input.userAgent?.slice(0, 400) ?? null,
          metadata: redactSensitiveMetadata(input.metadata ?? {}) as Prisma.InputJsonValue,
        },
      });
    } catch (err) {
      this.logger.error(`Failed to persist audit log for ${input.action}: ${(err as Error).message}`);
    }
  }
}

@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
