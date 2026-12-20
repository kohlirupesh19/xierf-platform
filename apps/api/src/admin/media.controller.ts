import {
  BadRequestException,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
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
import { StorageService } from '../storage/storage.module';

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

  @Get()
  async list(
    @Query('q') q?: string,
    @Query('kind') kind?: string,
    @Query('visibility') visibility?: string,
  ) {
    const base = this.getApiBaseUrl();
    const where: Record<string, unknown> = { deletedAt: null };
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
          select: {
            articleFiles: true,
            issueCovers: true,
            volumeCovers: true,
            editorialPhotos: true,
            announcementImages: true,
            settingsLogo: true,
            settingsFavicon: true,
          },
        },
      },
    });

    return {
      data: files.map((f) => {
        const refCount =
          f._count.articleFiles +
          f._count.issueCovers +
          f._count.volumeCovers +
          f._count.editorialPhotos +
          f._count.announcementImages +
          f._count.settingsLogo +
          f._count.settingsFavicon;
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
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.prisma.mediaFile.findFirst({ where: { id, deletedAt: null } });
    if (!file) throw new NotFoundException('Media file not found');
    const buffer = await this.storage.readFileBuffer(file.storageKey, file.storageProvider as 'local' | 's3');
    const safeName = file.originalName.replace(/[^\w.-]/g, '_').slice(0, 120);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(buffer);
  }

  @Delete(':id')
  async remove(
    @Param('id') id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const file = await this.prisma.mediaFile.findFirst({
      where: { id, deletedAt: null },
      include: {
        _count: {
          select: {
            articleFiles: true,
            issueCovers: true,
            volumeCovers: true,
            editorialPhotos: true,
            announcementImages: true,
            settingsLogo: true,
            settingsFavicon: true,
          },
        },
      },
    });
    if (!file) throw new NotFoundException('Media file not found');
    const refs =
      file._count.articleFiles +
      file._count.issueCovers +
      file._count.volumeCovers +
      file._count.editorialPhotos +
      file._count.announcementImages +
      file._count.settingsLogo +
      file._count.settingsFavicon;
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
