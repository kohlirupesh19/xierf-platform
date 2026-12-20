import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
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

@Controller('admin/volumes')
@RequirePermissions(PERMISSIONS.VOLUMES_MANAGE)
export class VolumesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  private getApiBaseUrl(): string {
    return this.config.get<string>('API_PUBLIC_URL') || `http://localhost:${this.config.get<string>('PORT') || 4000}`;
  }

  @Get()
  async list(@Query('journalId') journalId?: string) {
    const base = this.getApiBaseUrl();
    const volumes = await this.prisma.volume.findMany({
      where: journalId ? { journalId } : undefined,
      orderBy: [{ publicationYear: 'desc' }, { volumeNumber: 'desc' }],
      include: {
        journal: { select: { id: true, name: true, acronym: true, slug: true } },
        _count: { select: { issues: true, articles: true } },
      },
    });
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
      })),
    };
  }

  @Get(':id')
  async getOne(@Param('id') id: string) {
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
    const dup = await this.prisma.volume.findFirst({
      where: {
        volumeNumber: body.volumeNumber,
        publicationYear: body.publicationYear,
        ...(body.journalId ? { journalId: body.journalId } : {}),
      },
    });
    if (dup) {
      throw new ConflictException(
        `Volume ${body.volumeNumber} for year ${body.publicationYear} already exists for this journal.`,
      );
    }

    const created = await this.prisma.volume.create({
      data: {
        journalId: body.journalId ?? null,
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
      action: 'volume.created',
      resourceType: 'volume',
      resourceId: created.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { volumeNumber: created.volumeNumber, publicationYear: created.publicationYear },
    });

    return created;
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateVolumeSchema))
    body: Record<string, unknown>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.volume.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Volume not found');

    const updated = await this.prisma.volume.update({
      where: { id },
      data: {
        ...(body.journalId !== undefined ? { journalId: body.journalId as string | null } : {}),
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

    return updated;
  }

  @Post(':id/archive')
  async archive(
    @Param('id') id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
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
    @Param('id') id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.volume.findUnique({
      where: { id },
      include: { _count: { select: { issues: true, articles: true } } },
    });
    if (!existing) throw new NotFoundException('Volume not found');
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
