import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { PERMISSIONS } from '@ijfma/shared-types';
import { createVolumeSchema, updateVolumeSchema } from '@ijfma/validation';
import {
  CurrentAdmin,
  RequirePermissions,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { buildPublicMediaUrl } from '../common/media-url';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import {
  JOURNAL_SCOPES,
  assertJournalScope,
  assertJournalUnchanged,
  emergencyReasonFrom,
  journalScopeWhere,
  resolveOwnedJournalId,
} from '../common/journal-scope';
import { assertLinkablePublicMedia } from '../common/media-ownership';
import { assertPublishOnly } from '../supervisory/approval-snapshot';
import { SupervisoryService } from '../supervisory/supervisory.service';

@Controller('admin/volumes')
@RequirePermissions(PERMISSIONS.VOLUMES_MANAGE)
export class VolumesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
    private readonly supervisory: SupervisoryService,
  ) {}

  private getApiBaseUrl(): string {
    return this.config.get<string>('API_PUBLIC_URL') || `http://localhost:${this.config.get<string>('PORT') || 4000}`;
  }

  @Get()
  async list(@CurrentAdmin() actor: RequestAdminContext, @Query('journalId') journalId?: string) {
    const base = this.getApiBaseUrl();
    const volumes = await this.prisma.volume.findMany({
      where: journalScopeWhere(actor, JOURNAL_SCOPES.VOLUMES_ISSUES, journalId),
      orderBy: [{ publicationYear: 'desc' }, { volumeNumber: 'desc' }],
      include: {
        journal: { select: { id: true, name: true, acronym: true, slug: true } },
        _count: { select: { issues: true, articles: true } },
      },
    });
    const reviewMap = await this.supervisory.getLatestReviewMap(
      'VOLUME',
      volumes.map((v) => v.id),
    );
    return {
      data: volumes.map((v) => ({
        ...v,
        coverImageUrl: buildPublicMediaUrl(base, v.coverImageId),
        startDate: v.startDate?.toISOString() ?? null,
        endDate: v.endDate?.toISOString() ?? null,
        archivedAt: v.archivedAt?.toISOString() ?? null,
        createdAt: v.createdAt.toISOString(),
        updatedAt: v.updatedAt.toISOString(),
        issueCount: v._count.issues,
        articleCount: v._count.articles,
        supervisoryReview: reviewMap.get(v.id) ?? null,
      })),
    };
  }

  @Get(':id')
  async getOne(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() actor: RequestAdminContext) {
    const base = this.getApiBaseUrl();
    const v = await this.prisma.volume.findUnique({
      where: { id },
      include: {
        issues: {
          orderBy: { issueNumber: 'asc' },
          include: { _count: { select: { issueArticles: true } } },
        },
      },
    });
    if (!v) throw new NotFoundException('Volume not found');
    assertJournalScope(actor, v.journalId, JOURNAL_SCOPES.VOLUMES_ISSUES);
    return {
      ...v,
      coverImageUrl: buildPublicMediaUrl(base, v.coverImageId),
      startDate: v.startDate?.toISOString() ?? null,
      endDate: v.endDate?.toISOString() ?? null,
      archivedAt: v.archivedAt?.toISOString() ?? null,
      createdAt: v.createdAt.toISOString(),
      updatedAt: v.updatedAt.toISOString(),
    };
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(createVolumeSchema))
    body: {
      journalId?: string | null;
      volumeNumber: number;
      publicationYear: number;
      title?: string | null;
      description?: string | null;
      coverImageId?: string | null;
      startDate?: string | null;
      endDate?: string | null;
      status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
    },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const emergency = this.supervisory.assertRoutineOrEmergency(
      actor,
      emergencyReasonFrom(req),
      'create a volume',
    );
    const journalId = resolveOwnedJournalId(actor, JOURNAL_SCOPES.VOLUMES_ISSUES, body.journalId);
    await this.supervisory.assertNotRestricted(actor, journalId, 'VOLUME');
    if (body.status !== 'DRAFT') {
      throw new BadRequestException('Create the volume as a draft, then activate it once it is approved.');
    }
    await assertLinkablePublicMedia(this.prisma, body.coverImageId, { journalIds: [journalId], kind: 'image' });
    const dup = await this.prisma.volume.findFirst({
      where: {
        volumeNumber: body.volumeNumber,
        publicationYear: body.publicationYear,
        journalId,
      },
    });
    if (dup) {
      throw new ConflictException(
        `Volume ${body.volumeNumber} for year ${body.publicationYear} already exists for this journal.`,
      );
    }

    const created = await this.prisma.volume.create({
      data: {
        journalId,
        volumeNumber: body.volumeNumber,
        publicationYear: body.publicationYear,
        title: body.title ?? null,
        description: body.description ?? null,
        coverImageId: body.coverImageId ?? null,
        startDate: body.startDate ? new Date(body.startDate) : null,
        endDate: body.endDate ? new Date(body.endDate) : null,
        status: body.status,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: emergency.isEmergency ? 'volume.emergency_created' : 'volume.created',
      resourceType: 'volume',
      resourceId: created.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: {
        volumeNumber: created.volumeNumber,
        publicationYear: created.publicationYear,
        emergencyReason: emergency.reason,
      },
    });

    await this.supervisory.logActivity({
      journalId: created.journalId,
      actor,
      resourceType: 'VOLUME',
      resourceId: created.id,
      resourceTitle: created.title ? `Volume ${created.volumeNumber}: ${created.title}` : `Volume ${created.volumeNumber} (${created.publicationYear})`,
      action: emergency.isEmergency ? 'volume.emergency_created' : 'volume.created',
      summary: `Volume ${created.volumeNumber} (${created.publicationYear}) created${emergency.isEmergency ? ` [EMERGENCY: ${emergency.reason}]` : ''}`,
    });

    return created;
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateVolumeSchema))
    body: Record<string, unknown>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.volume.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Volume not found');
    this.supervisory.assertRoutineOrEmergency(
      actor,
      emergencyReasonFrom(req),
      'modify a volume',
    );
    assertJournalScope(actor, existing.journalId, JOURNAL_SCOPES.VOLUMES_ISSUES);
    assertJournalUnchanged(existing.journalId, body.journalId);
    await this.supervisory.assertNotRestricted(actor, existing.journalId, 'VOLUME');
    if (body.coverImageId !== undefined && body.coverImageId !== existing.coverImageId) {
      await assertLinkablePublicMedia(this.prisma, body.coverImageId as string | null, {
        journalIds: existing.journalId ? [existing.journalId] : null,
        kind: 'image',
      });
    }

    if (body.status === 'ACTIVE' && existing.status !== 'ACTIVE') {
      assertPublishOnly(existing, body);
      await this.supervisory.assertApprovedForPublish(
        actor,
        existing.journalId,
        'VOLUME',
        id,
        emergencyReasonFrom(req),
      );
    }

    const adoptedJournalId = existing.journalId ? null : ((body.journalId as string | null | undefined) ?? null);
    if (adoptedJournalId) {
      // Bring the legacy volume's contents along so they do not stay outside every journal.
      const orphaned = { volumeId: id, journalId: null };
      await this.prisma.$transaction([
        this.prisma.volume.update({ where: { id }, data: { journalId: adoptedJournalId } }),
        this.prisma.issue.updateMany({ where: orphaned, data: { journalId: adoptedJournalId } }),
        this.prisma.article.updateMany({ where: orphaned, data: { journalId: adoptedJournalId } }),
      ]);
    }

    const updated = await this.prisma.volume.update({
      where: { id },
      data: {
        ...(body.volumeNumber !== undefined ? { volumeNumber: body.volumeNumber as number } : {}),
        ...(body.publicationYear !== undefined ? { publicationYear: body.publicationYear as number } : {}),
        ...(body.title !== undefined ? { title: body.title as string | null } : {}),
        ...(body.description !== undefined ? { description: body.description as string | null } : {}),
        ...(body.coverImageId !== undefined ? { coverImageId: body.coverImageId as string | null } : {}),
        ...(body.startDate !== undefined
          ? { startDate: body.startDate ? new Date(body.startDate as string) : null }
          : {}),
        ...(body.endDate !== undefined
          ? { endDate: body.endDate ? new Date(body.endDate as string) : null }
          : {}),
        ...(body.status !== undefined
          ? {
              status: body.status as 'DRAFT' | 'ACTIVE' | 'ARCHIVED',
              archivedAt: body.status === 'ARCHIVED' ? new Date() : null,
            }
          : {}),
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'volume.updated',
      resourceType: 'volume',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { fields: Object.keys(body) },
    });

    await this.supervisory.logActivity({
      journalId: updated.journalId,
      actor,
      resourceType: 'VOLUME',
      resourceId: updated.id,
      resourceTitle: updated.title ? `Volume ${updated.volumeNumber}: ${updated.title}` : `Volume ${updated.volumeNumber} (${updated.publicationYear})`,
      action: 'volume.updated',
      summary: `Updated volume fields: ${Object.keys(body).join(', ')}`,
    });
    await this.supervisory.reviewLiveChange(
      actor,
      { journalId: updated.journalId, type: 'VOLUME', id, isLive: updated.status === 'ACTIVE' },
      'Edited while active.',
    );

    return updated;
  }

  @Post(':id/archive')
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.volume.findUnique({ where: { id }, select: { journalId: true } });
    if (!existing) throw new NotFoundException('Volume not found');
    assertJournalScope(actor, existing.journalId, JOURNAL_SCOPES.VOLUMES_ISSUES);
    await this.supervisory.assertNotRestricted(actor, existing.journalId, 'VOLUME');

    const updated = await this.prisma.volume.update({
      where: { id },
      data: { status: 'ARCHIVED', archivedAt: new Date() },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'volume.archived',
      resourceType: 'volume',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
    return updated;
  }

  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.volume.findUnique({
      where: { id },
      include: { _count: { select: { issues: true, articles: true } } },
    });
    if (!existing) throw new NotFoundException('Volume not found');
    assertJournalScope(actor, existing.journalId, JOURNAL_SCOPES.VOLUMES_ISSUES);
    await this.supervisory.assertNotRestricted(actor, existing.journalId, 'VOLUME');
    if (existing._count.issues > 0 || existing._count.articles > 0) {
      throw new ConflictException(
        'Cannot delete a volume that contains issues or articles. Archive it instead.',
      );
    }
    await this.prisma.volume.delete({ where: { id } });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'volume.deleted',
      resourceType: 'volume',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
    return { deleted: true };
  }
}
