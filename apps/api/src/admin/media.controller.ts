import {
  BadRequestException,
  ConflictException,
  Controller,
  ForbiddenException,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { PERMISSIONS } from '@ijfma/shared-types';
import {
  CurrentAdmin,
  RequirePermissions,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { buildAdminMediaUrl, buildPublicMediaUrl } from '../common/media-url';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import type { Prisma } from '@prisma/client';
import { streamStoredFile } from '../storage/file-response';
import { StorageService } from '../storage/storage.module';
import { JOURNAL_SCOPES, accessibleJournalIds, assertJournalScope } from '../common/journal-scope';

/** Every relation that can point at a media file. A file with any of these must not be deleted. */
const MEDIA_REFERENCE_COUNTS = {
  articleFiles: true,
  issueCovers: true,
  volumeCovers: true,
  editorialPhotos: true,
  announcementImages: true,
  specialIssueBanners: true,
  journalLogos: true,
  journalCovers: true,
  publisherLogos: true,
  settingsLogo: true,
  settingsFavicon: true,
  manuscriptVersions: true,
  reviewAttachments: true,
} satisfies Prisma.MediaFileCountOutputTypeSelect;

/** Confidential peer-review files are only ever served through the manuscript endpoints. */
const NOT_PEER_REVIEW: Prisma.MediaFileWhereInput = {
  manuscriptVersions: { none: {} },
  reviewAttachments: { none: {} },
};

function countReferences(counts: Record<keyof typeof MEDIA_REFERENCE_COUNTS, number>): number {
  return Object.values(counts).reduce((total, count) => total + count, 0);
}

@Controller('admin/media')
@RequirePermissions(PERMISSIONS.MEDIA_MANAGE)
export class MediaController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  private getApiBaseUrl(): string {
    return this.config.get<string>('API_PUBLIC_URL') || `http://localhost:${this.config.get<string>('PORT') || 4000}`;
  }

  /**
   * Journal staff see their journals' files and their own uploads. Unattached PRIVATE files belong to
   * whoever uploaded them: they may be manuscripts an author has not submitted yet.
   */
  private visibleTo(actor: RequestAdminContext): Prisma.MediaFileWhereInput {
    const journalIds = accessibleJournalIds(actor, JOURNAL_SCOPES.MEDIA);
    const byScope: Prisma.MediaFileWhereInput =
      journalIds === null ? { visibility: 'PUBLIC' } : { journalId: { in: journalIds }, visibility: 'PUBLIC' };
    const privateByScope: Prisma.MediaFileWhereInput = {
      visibility: 'PRIVATE',
      journalId: journalIds === null ? { not: null } : { in: journalIds },
    };
    return { OR: [byScope, privateByScope, { uploadedById: actor.id }] };
  }

  private async findVisibleFile(id: string, actor: RequestAdminContext) {
    const file = await this.prisma.mediaFile.findFirst({
      where: { id, deletedAt: null, AND: [NOT_PEER_REVIEW, this.visibleTo(actor)] },
      include: { _count: { select: MEDIA_REFERENCE_COUNTS } },
    });
    if (file) {
      // Supplementary files are stored as an id list, not a relation.
      const supplementary = await this.prisma.manuscriptVersion.count({ where: { supplementaryIds: { has: id } } });
      if (supplementary === 0) return file;
    }
    throw new NotFoundException('Media file not found');
  }

  /** Files are filed under the chosen journal, or the uploader's only journal when none was sent. */
  private resolveUploadJournalId(actor: RequestAdminContext, requested: string | undefined): string | null {
    if (requested) {
      assertJournalScope(actor, requested, JOURNAL_SCOPES.MEDIA);
      return requested;
    }
    const journalIds = accessibleJournalIds(actor, JOURNAL_SCOPES.MEDIA);
    if (journalIds?.length === 0) {
      throw new ForbiddenException('You do not manage media on any journal.');
    }
    return journalIds?.length === 1 ? journalIds[0] : null;
  }

  @Get()
  async list(
    @CurrentAdmin() actor: RequestAdminContext,
    @Query('q') q?: string,
    @Query('kind') kind?: string,
    @Query('visibility') visibility?: string,
    @Query('journalId') journalId?: string,
  ) {
    const base = this.getApiBaseUrl();
    if (journalId) assertJournalScope(actor, journalId, JOURNAL_SCOPES.MEDIA);
    const where: Prisma.MediaFileWhereInput = {
      deletedAt: null,
      AND: [NOT_PEER_REVIEW, this.visibleTo(actor)],
      ...(journalId ? { journalId } : {}),
    };
    if (visibility === 'PUBLIC' || visibility === 'PRIVATE') where.visibility = visibility;
    if (kind === 'pdf') where.mimeType = 'application/pdf';
    if (kind === 'image') where.mimeType = { startsWith: 'image/' };
    if (q && q.trim()) {
      where.originalName = { contains: q.trim(), mode: 'insensitive' };
    }

    const files = await this.prisma.mediaFile.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        uploadedBy: { select: { email: true, fullName: true } },
        _count: {
          select: MEDIA_REFERENCE_COUNTS,
        },
      },
    });

    return {
      data: files.map((f) => {
        const refCount = countReferences(f._count);
        return {
          id: f.id,
          originalName: f.originalName,
          mimeType: f.mimeType,
          sizeBytes: f.sizeBytes,
          visibility: f.visibility,
          storageProvider: f.storageProvider,
          altText: f.altText,
          uploadedBy: f.uploadedBy?.email ?? null,
          referenceCount: refCount,
          url:
            f.visibility === 'PUBLIC'
              ? buildPublicMediaUrl(base, f.id)
              : buildAdminMediaUrl(base, f.id),
          createdAt: f.createdAt.toISOString(),
        };
      }),
    };
  }

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  async upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Query('visibility') visibilityQuery: string | undefined,
    @Query('expectedKind') expectedKindQuery: string | undefined,
    @Query('journalId') journalIdQuery: string | undefined,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    if (!file || !file.buffer) {
      throw new BadRequestException('No file uploaded');
    }

    const visibility: 'PUBLIC' | 'PRIVATE' =
      visibilityQuery === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
    const expectedKind =
      expectedKindQuery === 'pdf'
        ? 'pdf'
        : expectedKindQuery === 'image'
          ? 'image'
          : undefined;

    const journalId = this.resolveUploadJournalId(actor, journalIdQuery);
    const stored = await this.storage.saveValidatedFile(file.buffer, visibility, expectedKind);
    const safeOriginalName = (file.originalname || 'upload').replace(/[^\w.\- ]/g, '_').slice(0, 180);

    const record = await this.prisma.mediaFile.create({
      data: {
        originalName: safeOriginalName,
        storageKey: stored.storageKey,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        sha256Checksum: stored.sha256Checksum,
        visibility,
        storageProvider: stored.storageProvider,
        uploadedById: actor.id,
        journalId,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'media.uploaded',
      resourceType: 'media_file',
      resourceId: record.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: {
        originalName: record.originalName,
        mimeType: record.mimeType,
        sizeBytes: record.sizeBytes,
        visibility: record.visibility,
      },
    });

    const base = this.getApiBaseUrl();
    return {
      id: record.id,
      originalName: record.originalName,
      mimeType: record.mimeType,
      sizeBytes: record.sizeBytes,
      visibility: record.visibility,
      url:
        record.visibility === 'PUBLIC'
          ? buildPublicMediaUrl(base, record.id)
          : buildAdminMediaUrl(base, record.id),
      createdAt: record.createdAt.toISOString(),
    };
  }

  @Get(':id/download')
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.findVisibleFile(id, actor);
    return streamStoredFile(this.storage, res, file, {
      fileName: file.originalName,
      disposition: 'inline',
      cacheControl: 'private, no-store',
    });
  }

  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const file = await this.findVisibleFile(id, actor);
    const refs = countReferences(file._count);
    if (refs > 0) {
      throw new ConflictException(
        `This file is currently linked to ${refs} record(s) and cannot be deleted.`,
      );
    }

    await this.prisma.mediaFile.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await this.storage.deleteFile(file.storageKey, file.storageProvider as 'local' | 's3');

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'media.deleted',
      resourceType: 'media_file',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { originalName: file.originalName },
    });

    return { deleted: true };
  }
}
