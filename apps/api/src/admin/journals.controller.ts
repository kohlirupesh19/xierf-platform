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
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { PERMISSIONS } from '@ijfma/shared-types';
import { createJournalSchema, updateJournalSchema } from '@ijfma/validation';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { RevalidationService } from '../revalidation/revalidation.module';
import { CsrfGuard, PermissionsGuard, SessionAuthGuard } from '../auth/guards';
import { CurrentAdmin, RequirePermissions } from '../common/decorators';
import { validateWithZod } from '../common/http';
import { buildPublicMediaUrl } from '../common/media-url';
import { PreviewTokenService } from '../common/preview-token.service';

@Controller('admin/journals')
@UseGuards(SessionAuthGuard, CsrfGuard, PermissionsGuard)
export class JournalsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidation: RevalidationService,
    private readonly previewTokens: PreviewTokenService,
    private readonly config: ConfigService,
  ) {}

  private mediaUrl(id?: string | null) {
    const base = this.config.get<string>('API_PUBLIC_URL') || 'http://localhost:4000';
    return buildPublicMediaUrl(base, id);
  }

  private serialize(j: any) {
    return {
      ...j,
      logoUrl: this.mediaUrl(j.logo?.id),
      coverImageUrl: this.mediaUrl(j.coverImage?.id),
      volumeCount: j._count?.volumes ?? 0,
      issueCount: j._count?.issues ?? 0,
      articleCount: j._count?.articles ?? 0,
      editorialCount: j._count?.editorialAssignments ?? 0,
    };
  }

  @Get()
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
  async list(
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('includeDeleted') includeDeleted?: string,
  ) {
    const where: Record<string, unknown> = {};
    if (includeDeleted !== 'true') {
      where.deletedAt = null;
    }
    if (status && ['DRAFT', 'ACTIVE', 'ARCHIVED'].includes(status)) {
      where.status = status;
    }
    if (q?.trim()) {
      const term = q.trim();
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { acronym: { contains: term, mode: 'insensitive' } },
        { standardAbbreviation: { contains: term, mode: 'insensitive' } },
        { slug: { contains: term, mode: 'insensitive' } },
      ];
    }

    const rows = await this.prisma.journal.findMany({
      where,
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
      include: {
        logo: { select: { id: true, storageKey: true } },
        coverImage: { select: { id: true, storageKey: true } },
        _count: {
          select: {
            volumes: true,
            issues: true,
            articles: true,
            editorialAssignments: true,
          },
        },
      },
    });
    return { data: rows.map((r) => this.serialize(r)) };
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
  async getOne(@Param('id', ParseUUIDPipe) id: string) {
    const j = await this.prisma.journal.findUnique({
      where: { id },
      include: {
        logo: { select: { id: true, storageKey: true, originalName: true } },
        coverImage: { select: { id: true, storageKey: true, originalName: true } },
        _count: {
          select: {
            volumes: true,
            issues: true,
            articles: true,
            editorialAssignments: true,
            specialIssues: true,
            callsForPapers: true,
          },
        },
      },
    });
    if (!j) throw new NotFoundException('Journal not found');
    return this.serialize(j);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
  async create(
    @Body() body: unknown,
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const data = validateWithZod(createJournalSchema, body);
    const conflict = await this.prisma.journal.findFirst({
      where: { OR: [{ slug: data.slug }, { acronym: data.acronym }] },
      select: { id: true, slug: true, acronym: true },
    });
    if (conflict) {
      throw new ConflictException(
        conflict.slug === data.slug
          ? `A journal with slug "${data.slug}" already exists.`
          : `A journal with acronym "${data.acronym}" already exists.`,
      );
    }

    const created = await this.prisma.journal.create({
      data: {
        publisherId: 'default',
        ...data,
        status: 'DRAFT',
        isPublic: false,
      },
      include: {
        logo: { select: { id: true, storageKey: true } },
        coverImage: { select: { id: true, storageKey: true } },
      },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.created',
      resourceType: 'Journal',
      resourceId: created.id,
      ipAddress: req.ip,
      metadata: { acronym: created.acronym, slug: created.slug },
    });

    return this.serialize(created);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const existing = await this.prisma.journal.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Journal not found');

    const data = validateWithZod(updateJournalSchema, body);
    if (data.slug || data.acronym) {
      const conflict = await this.prisma.journal.findFirst({
        where: {
          id: { not: id },
          OR: [
            ...(data.slug ? [{ slug: data.slug }] : []),
            ...(data.acronym ? [{ acronym: data.acronym }] : []),
          ],
        },
        select: { slug: true, acronym: true },
      });
      if (conflict) {
        throw new ConflictException('Another journal already uses that slug or acronym.');
      }
    }

    const updated = await this.prisma.journal.update({
      where: { id },
      data,
      include: {
        logo: { select: { id: true, storageKey: true } },
        coverImage: { select: { id: true, storageKey: true } },
      },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.updated',
      resourceType: 'Journal',
      resourceId: id,
      ipAddress: req.ip,
      metadata: { acronym: updated.acronym, slug: updated.slug },
    });

    await this.revalidation.revalidatePaths(
      ['/', '/journals', `/journals/${existing.slug}`, `/journals/${updated.slug}`],
      ['journals', 'publisher'],
      'journal.updated',
    );

    return this.serialize(updated);
  }

  @Post(':id/publish')
  @RequirePermissions(PERMISSIONS.JOURNALS_PUBLISH)
  async publish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const existing = await this.prisma.journal.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) throw new NotFoundException('Journal not found');

    const updated = await this.prisma.journal.update({
      where: { id },
      data: {
        status: 'ACTIVE',
        isPublic: true,
        publishedAt: existing.publishedAt ?? new Date(),
        unpublishedAt: null,
        archivedAt: null,
      },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.published',
      resourceType: 'Journal',
      resourceId: id,
      ipAddress: req.ip,
      metadata: { acronym: updated.acronym, slug: updated.slug },
    });

    await this.revalidation.revalidatePaths(
      ['/', '/journals', `/journals/${updated.slug}`, '/sitemap.xml'],
      ['journals', 'publisher'],
      'journal.published',
    );

    return updated;
  }

  @Post(':id/unpublish')
  @RequirePermissions(PERMISSIONS.JOURNALS_PUBLISH)
  async unpublish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const existing = await this.prisma.journal.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Journal not found');

    const updated = await this.prisma.journal.update({
      where: { id },
      data: { status: 'DRAFT', isPublic: false, unpublishedAt: new Date() },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.unpublished',
      resourceType: 'Journal',
      resourceId: id,
      ipAddress: req.ip,
      metadata: { acronym: updated.acronym, slug: updated.slug },
    });

    await this.revalidation.revalidatePaths(
      ['/', '/journals', `/journals/${updated.slug}`, '/sitemap.xml'],
      ['journals', 'publisher'],
      'journal.unpublished',
    );

    return updated;
  }

  @Post(':id/archive')
  @RequirePermissions(PERMISSIONS.JOURNALS_PUBLISH)
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const existing = await this.prisma.journal.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Journal not found');

    const updated = await this.prisma.journal.update({
      where: { id },
      data: { status: 'ARCHIVED', isPublic: false, archivedAt: new Date() },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.archived',
      resourceType: 'Journal',
      resourceId: id,
      ipAddress: req.ip,
    });

    await this.revalidation.revalidatePaths(
      ['/', '/journals', `/journals/${updated.slug}`],
      ['journals', 'publisher'],
      'journal.archived',
    );
    return updated;
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.JOURNALS_PUBLISH)
  async softDelete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const existing = await this.prisma.journal.findUnique({
      where: { id },
      include: { _count: { select: { issues: true, articles: true } } },
    });
    if (!existing) throw new NotFoundException('Journal not found');
    if (existing._count.issues > 0 || existing._count.articles > 0) {
      throw new BadRequestException(
        'Cannot delete a journal that contains issues or articles. Archive it instead.',
      );
    }

    const updated = await this.prisma.journal.update({
      where: { id },
      data: { status: 'ARCHIVED', isPublic: false, deletedAt: new Date() },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.deleted',
      resourceType: 'Journal',
      resourceId: id,
      ipAddress: req.ip,
    });

    await this.revalidation.revalidatePaths(['/', '/journals'], ['journals', 'publisher'], 'journal.deleted');
    return { ok: true, id: updated.id };
  }

  @Post(':id/restore')
  @RequirePermissions(PERMISSIONS.JOURNALS_PUBLISH)
  async restore(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const updated = await this.prisma.journal.update({
      where: { id },
      data: { deletedAt: null, status: 'DRAFT', isPublic: false },
    });
    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.restored',
      resourceType: 'Journal',
      resourceId: id,
      ipAddress: req.ip,
    });
    return updated;
  }

  @Post(':id/preview-token')
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
  async createPreviewToken(@Param('id', ParseUUIDPipe) id: string) {
    const existing = await this.prisma.journal.findUnique({ where: { id }, select: { id: true, slug: true } });
    if (!existing) throw new NotFoundException('Journal not found');
    const signed = this.previewTokens.signToken('journal', existing.id, 900);
    return { ...signed, slug: existing.slug };
  }

  @Get(':id/export')
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
  async exportMetadata(@Param('id', ParseUUIDPipe) id: string) {
    const j = await this.prisma.journal.findUnique({
      where: { id },
      include: {
        volumes: { orderBy: { volumeNumber: 'asc' } },
        issues: { orderBy: [{ publicationYear: 'desc' }, { issueNumber: 'desc' }] },
        articles: {
          orderBy: { createdAt: 'desc' },
          include: { articleAuthors: { include: { author: true }, orderBy: { authorOrder: 'asc' } } },
        },
        editorialAssignments: {
          include: { member: true },
          orderBy: { displayOrder: 'asc' },
        },
      },
    });
    if (!j) throw new NotFoundException('Journal not found');
    return {
      exportedAt: new Date().toISOString(),
      journal: j,
    };
  }

  @Get(':id/pages')
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
  async listJournalPages(@Param('id', ParseUUIDPipe) id: string) {
    const journal = await this.prisma.journal.findUnique({ where: { id }, select: { id: true, slug: true } });
    if (!journal) throw new NotFoundException('Journal not found');

    const [globalPages, overrides] = await Promise.all([
      this.prisma.journalPage.findMany({
        where: { journalId: null },
        orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }],
      }),
      this.prisma.journalPage.findMany({
        where: { journalId: id },
        orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }],
      }),
    ]);

    const overrideMap = new Map(overrides.map((o) => [o.slug.replace(`${journal.slug}__`, ''), o]));
    return {
      data: globalPages.map((gp) => {
        const ov = overrideMap.get(gp.slug);
        return {
          baseSlug: gp.slug,
          category: gp.category,
          title: ov?.title ?? gp.title,
          summary: ov?.summary ?? gp.summary,
          contentHtml: ov?.contentHtml ?? gp.contentHtml,
          isPublished: ov?.isPublished ?? gp.isPublished,
          isOverride: Boolean(ov),
          updatedAt: (ov ?? gp).updatedAt,
        };
      }),
    };
  }

  @Put(':id/pages/:pageSlug')
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
  async upsertJournalPage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pageSlug') pageSlug: string,
    @Body() body: { title: string; summary?: string | null; contentHtml: string; isPublished?: boolean; category?: 'ABOUT' | 'ETHICS' | 'AUTHOR' | 'POLICY' | 'GENERAL' },
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const journal = await this.prisma.journal.findUnique({ where: { id }, select: { id: true, slug: true } });
    if (!journal) throw new NotFoundException('Journal not found');
    const overrideSlug = `${journal.slug}__${pageSlug}`;
    const existing = await this.prisma.journalPage.findUnique({ where: { slug: overrideSlug } });
    const base = await this.prisma.journalPage.findUnique({ where: { slug: pageSlug } });

    const saved = existing
      ? await this.prisma.journalPage.update({
          where: { id: existing.id },
          data: {
            title: body.title,
            summary: body.summary ?? null,
            contentHtml: body.contentHtml,
            isPublished: body.isPublished ?? true,
          },
        })
      : await this.prisma.journalPage.create({
          data: {
            journalId: id,
            slug: overrideSlug,
            title: body.title,
            category: body.category ?? base?.category ?? 'POLICY',
            summary: body.summary ?? null,
            contentHtml: body.contentHtml,
            displayOrder: base?.displayOrder ?? 100,
            isPublished: body.isPublished ?? true,
          },
        });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.page.updated',
      resourceType: 'JournalPage',
      resourceId: saved.id,
      ipAddress: req.ip,
      metadata: { journalSlug: journal.slug, pageSlug },
    });

    await this.revalidation.revalidatePaths(
      [`/journals/${journal.slug}`, `/journals/${journal.slug}/policies/${pageSlug}`, `/journals/${journal.slug}/author-guidelines`],
      ['pages', 'journals'],
      'journal.page.updated',
    );
    return saved;
  }
}
