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

function toAuditRow(input: AuditLogInput): Prisma.AuditLogCreateManyInput {
  return {
    actorId: input.actorId ?? null,
    actorEmail: input.actorEmail ?? null,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId ?? null,
    outcome: input.outcome ?? 'SUCCESS',
    ipAddress: input.ipAddress ?? null,
    userAgent: input.userAgent?.slice(0, 400) ?? null,
    metadata: redactSensitiveMetadata(input.metadata ?? {}) as Prisma.InputJsonValue,
  };
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditLogInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({ data: toAuditRow(input) });
    } catch (err) {
      this.logger.error(`Failed to persist audit log for ${input.action}: ${(err as Error).message}`);
    }
  }

  /** Stores the entries in the caller's transaction, so a failure here also undoes the audited change. */
  async logManyInTransaction(tx: Prisma.TransactionClient, inputs: AuditLogInput[]): Promise<void> {
    await tx.auditLog.createMany({ data: inputs.map(toAuditRow) });
  }
}

@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
