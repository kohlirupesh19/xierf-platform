import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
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
import type { z } from 'zod';
import { createJournalSchema, updateJournalSchema } from '@ijfma/validation';
import { createJournalPageSchema, reorderJournalPagesSchema, updateJournalPageSchema } from './site-content.schemas';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { RevalidationService } from '../revalidation/revalidation.module';
import { assertJournalSetupAccess, CsrfGuard, PermissionsGuard, SessionAuthGuard } from '../auth/guards';
import { CurrentAdmin, RequirePermissions, type RequestAdminContext } from '../common/decorators';
import { SupervisoryService } from '../supervisory/supervisory.service';
import {
  JOURNAL_SCOPES,
  accessibleJournalIds,
  assertJournalScope,
  emergencyReasonFrom,
} from '../common/journal-scope';
import { journalSlugRenameOperations } from './journal-slug-rename';
import type { JournalPage, Prisma, ReviewResourceType } from '@prisma/client';
import { validateWithZod, ZodValidationPipe } from '../common/http';
import { buildPublicMediaUrl } from '../common/media-url';
import { PreviewTokenService } from '../common/preview-token.service';
import { sanitizeCmsHtml } from '../common/security';

function normalizePageSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/** A journal's own copy of a page shared by all journals. */
function journalCopyOf(
  base: JournalPage,
  journalId: string,
  slug: string,
  displayOrder: number,
): Prisma.JournalPageUncheckedCreateInput {
  return {
    journalId,
    slug,
    displayOrder,
    title: base.title,
    category: base.category,
    summary: base.summary,
    contentHtml: base.contentHtml,
    seoTitle: base.seoTitle,
    seoDescription: base.seoDescription,
    isPublished: base.isPublished,
    isVisibleInNav: base.isVisibleInNav,
    showInFooter: base.showInFooter,
    showInSitemap: base.showInSitemap,
    navigationGroup: base.navigationGroup,
    isCustom: false,
  };
}

@Controller('admin/journals')
@UseGuards(SessionAuthGuard, CsrfGuard, PermissionsGuard)
export class JournalsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidation: RevalidationService,
    private readonly previewTokens: PreviewTokenService,
    private readonly config: ConfigService,
    private readonly supervisory: SupervisoryService,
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
  async list(
    @CurrentAdmin() admin: RequestAdminContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('includeDeleted') includeDeleted?: string,
  ) {
    const accessibleIds = accessibleJournalIds(admin, JOURNAL_SCOPES.JOURNAL_LIST);
    if (accessibleIds?.length === 0) {
      throw new ForbiddenException('Not authorized to list journals.');
    }
    const where: Record<string, unknown> = accessibleIds === null ? {} : { id: { in: accessibleIds } };
    if (includeDeleted !== 'true' || accessibleIds !== null) {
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
  async getOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: RequestAdminContext,
  ) {
    assertJournalSetupAccess(admin, id);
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
    @CurrentAdmin() admin: RequestAdminContext,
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
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalScope(admin, id, JOURNAL_SCOPES.JOURNAL_LIFECYCLE);
    const existing = await this.prisma.journal.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) throw new NotFoundException('Journal not found');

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

    const updated = await this.prisma.$transaction(async (tx) => {
      const journal = await tx.journal.update({
        where: { id },
        data,
        include: {
          logo: { select: { id: true, storageKey: true } },
          coverImage: { select: { id: true, storageKey: true } },
        },
      });
      if (journal.slug !== existing.slug) {
        await journalSlugRenameOperations(tx, id, existing.slug, journal.slug);
      }
      return journal;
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
      [
        '/',
        '/journals',
        '/journals/compare',
        `/journals/${existing.slug}`,
        `/journals/${updated.slug}`,
        `/journals/${updated.slug}/about`,
        `/journals/${updated.slug}/apc`,
        `/journals/${updated.slug}/submission`,
        '/sitemap.xml',
      ],
      ['journals', 'publisher'],
      'journal.updated',
    );

    return this.serialize(updated);
  }

  @Post(':id/publish')
  @RequirePermissions(PERMISSIONS.JOURNALS_PUBLISH)
  async publish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalScope(admin, id, JOURNAL_SCOPES.JOURNAL_LIFECYCLE);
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
      [
        '/',
        '/about',
        '/initiatives',
        '/journals',
        '/journals/compare',
        '/editorial-team',
        `/journals/${updated.slug}`,
        `/journals/${updated.slug}/about`,
        '/sitemap.xml',
      ],
      ['journals', 'publisher', 'pages'],
      'journal.published',
    );

    return updated;
  }

  @Post(':id/unpublish')
  @RequirePermissions(PERMISSIONS.JOURNALS_PUBLISH)
  async unpublish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalScope(admin, id, JOURNAL_SCOPES.JOURNAL_LIFECYCLE);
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
      [
        '/',
        '/about',
        '/initiatives',
        '/journals',
        '/journals/compare',
        '/editorial-team',
        `/journals/${updated.slug}`,
        `/journals/${updated.slug}/about`,
        '/sitemap.xml',
      ],
      ['journals', 'publisher', 'pages'],
      'journal.unpublished',
    );

    return updated;
  }

  @Post(':id/archive')
  @RequirePermissions(PERMISSIONS.JOURNALS_PUBLISH)
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalScope(admin, id, JOURNAL_SCOPES.JOURNAL_LIFECYCLE);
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
      [
        '/',
        '/about',
        '/initiatives',
        '/journals',
        '/journals/compare',
        '/editorial-team',
        `/journals/${updated.slug}`,
        `/journals/${updated.slug}/about`,
        '/sitemap.xml',
      ],
      ['journals', 'publisher', 'pages'],
      'journal.archived',
    );
    return updated;
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.JOURNALS_PUBLISH)
  async softDelete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalScope(admin, id, JOURNAL_SCOPES.JOURNAL_LIFECYCLE);
    const existing = await this.prisma.journal.findUnique({
      where: { id },
      include: { _count: { select: { volumes: true, issues: true, articles: true, manuscripts: true } } },
    });
    if (!existing) throw new NotFoundException('Journal not found');
    const { volumes, issues, articles, manuscripts } = existing._count;
    if (volumes + issues + articles + manuscripts > 0) {
      throw new BadRequestException(
        'Cannot delete a journal that contains volumes, issues, articles, or manuscripts. Archive it instead.',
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
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalScope(admin, id, JOURNAL_SCOPES.JOURNAL_LIFECYCLE);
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
  async createPreviewToken(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: RequestAdminContext,
  ) {
    assertJournalScope(admin, id, JOURNAL_SCOPES.JOURNAL_LIFECYCLE);
    const existing = await this.prisma.journal.findUnique({ where: { id }, select: { id: true, slug: true } });
    if (!existing) throw new NotFoundException('Journal not found');
    const signed = this.previewTokens.signToken('journal', existing.id, 900);
    return { ...signed, slug: existing.slug };
  }

  @Get(':id/export')
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
  async exportMetadata(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: RequestAdminContext,
  ) {
    assertJournalScope(admin, id, JOURNAL_SCOPES.JOURNAL_LIFECYCLE);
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

  /** A page counts as a policy when either its stored or its requested category says so. */
  private async assertPageEditable(
    admin: RequestAdminContext,
    journalId: string,
    categories: Array<string | null | undefined>,
  ): Promise<void> {
    const isPolicy = categories.some((c) => (c ?? '').toUpperCase().includes('POLICY'));
    const types: ReviewResourceType[] = isPolicy ? ['JOURNAL_PAGE', 'JOURNAL_POLICY'] : ['JOURNAL_PAGE'];
    for (const type of types) {
      await this.supervisory.assertNotRestricted(admin, journalId, type);
    }
  }

  @Get(':id/pages')
  async listJournalPages(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: RequestAdminContext,
  ) {
    assertJournalSetupAccess(admin, id);
    const journal = await this.prisma.journal.findUnique({ where: { id }, select: { id: true, slug: true } });
    if (!journal) throw new NotFoundException('Journal not found');

    const [globalPages, journalRows] = await Promise.all([
      this.prisma.journalPage.findMany({
        where: { journalId: null, scope: 'JOURNAL_TEMPLATE' },
        orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }],
      }),
      this.prisma.journalPage.findMany({
        where: { journalId: id, scope: 'JOURNAL' },
        orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }],
      }),
    ]);

    const prefix = `${journal.slug}__`;
    const overrideMap = new Map<string, (typeof journalRows)[number]>();
    const customPages: Array<(typeof journalRows)[number]> = [];

    for (const row of journalRows) {
      const baseSlug = row.slug.startsWith(prefix) ? row.slug.slice(prefix.length) : row.slug;
      if (row.isCustom) {
        customPages.push(row);
      } else {
        overrideMap.set(baseSlug, row);
      }
    }

    const items = globalPages.map((gp) => {
      const ov = overrideMap.get(gp.slug);
      overrideMap.delete(gp.slug);
      const effective = ov ?? gp;
      return {
        id: effective.id,
        baseSlug: gp.slug,
        category: effective.category,
        title: effective.title,
        summary: effective.summary,
        contentHtml: effective.contentHtml,
        isPublished: effective.isPublished,
        isVisibleInNav: effective.isVisibleInNav,
        showInFooter: effective.showInFooter,
        showInSitemap: effective.showInSitemap,
        navigationGroup: effective.navigationGroup,
        displayOrder: effective.displayOrder,
        seoTitle: effective.seoTitle,
        seoDescription: effective.seoDescription,
        canonicalUrl: effective.canonicalUrl,
        isOverride: Boolean(ov),
        isCustom: false,
        headingId: effective.headingId ?? null,
        sourceType: (ov ? 'override' : 'template') as 'override' | 'custom' | 'template',
        updatedAt: effective.updatedAt,
      };
    });

    // Include journal-specific custom pages (and any orphaned overrides)
    for (const [baseSlug, row] of overrideMap.entries()) {
      items.push({
        id: row.id,
        baseSlug,
        category: row.category,
        title: row.title,
        summary: row.summary,
        contentHtml: row.contentHtml,
        isPublished: row.isPublished,
        isVisibleInNav: row.isVisibleInNav,
        showInFooter: row.showInFooter,
        showInSitemap: row.showInSitemap,
        navigationGroup: row.navigationGroup,
        displayOrder: row.displayOrder,
        seoTitle: row.seoTitle,
        seoDescription: row.seoDescription,
        canonicalUrl: row.canonicalUrl,
        isOverride: true,
        isCustom: true,
        headingId: row.headingId ?? null,
        sourceType: 'custom',
        updatedAt: row.updatedAt,
      });
    }

    for (const row of customPages) {
      const baseSlug = row.slug.startsWith(prefix) ? row.slug.slice(prefix.length) : row.slug;
      items.push({
        id: row.id,
        baseSlug,
        category: row.category,
        title: row.title,
        summary: row.summary,
        contentHtml: row.contentHtml,
        isPublished: row.isPublished,
        isVisibleInNav: row.isVisibleInNav,
        showInFooter: row.showInFooter,
        showInSitemap: row.showInSitemap,
        navigationGroup: row.navigationGroup,
        displayOrder: row.displayOrder,
        seoTitle: row.seoTitle,
        seoDescription: row.seoDescription,
        canonicalUrl: row.canonicalUrl,
        isOverride: false,
        isCustom: true,
        headingId: row.headingId ?? null,
        sourceType: 'custom',
        updatedAt: row.updatedAt,
      });
    }

    items.sort((a, b) => a.displayOrder - b.displayOrder || a.title.localeCompare(b.title));

    return { data: items };
  }

  @Post(':id/pages')
  async createCustomJournalPage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(createJournalPageSchema)) body: z.infer<typeof createJournalPageSchema>,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalSetupAccess(admin, id);
    this.supervisory.assertRoutineOrEmergency(
      admin,
      emergencyReasonFrom(req),
      'create journal pages',
    );
    const journal = await this.prisma.journal.findUnique({ where: { id }, select: { id: true, slug: true } });
    if (!journal) throw new NotFoundException('Journal not found');

    await this.assertPageEditable(admin, id, [body.category]);
    const { title } = body;

    const baseSlug = normalizePageSlug(body.slug?.trim() || title);
    if (!baseSlug) throw new BadRequestException('A valid URL slug is required.');

    const fullSlug = `${journal.slug}__${baseSlug}`;
    const [existingJournalPage, existingGlobal] = await Promise.all([
      this.prisma.journalPage.findUnique({ where: { slug: fullSlug }, select: { id: true } }),
      this.prisma.journalPage.findFirst({ where: { journalId: null, slug: baseSlug }, select: { id: true } }),
    ]);

    if (existingJournalPage || existingGlobal) {
      throw new ConflictException(`A page with slug "${baseSlug}" already exists for this journal.`);
    }

    if (body.headingId) {
      const heading = await this.prisma.journalNavItem.findFirst({
        where: { id: body.headingId, journalId: id, parentId: null },
        select: { id: true },
      });
      if (!heading) {
        throw new BadRequestException('Selected main navigation heading does not belong to this journal.');
      }
    }

    const isPublished = body.isPublished ?? false;
    const saved = await this.prisma.journalPage.create({
      data: {
        journalId: id,
        slug: fullSlug,
        title,
        category: body.category?.trim() || 'GENERAL',
        summary: body.summary?.trim() || null,
        contentHtml: sanitizeCmsHtml(body.contentHtml),
        seoTitle: body.seoTitle?.trim() || null,
        seoDescription: body.seoDescription?.trim() || null,
        canonicalUrl: body.canonicalUrl?.trim() || null,
        displayOrder: Number.isFinite(body.displayOrder) ? Number(body.displayOrder) : 200,
        isPublished,
        isVisibleInNav: body.isVisibleInNav ?? true,
        showInFooter: body.showInFooter ?? false,
        showInSitemap: body.showInSitemap ?? true,
        navigationGroup: body.navigationGroup?.trim() || 'main',
        headingId: body.headingId || null,
        isCustom: true,
        publishedAt: isPublished ? new Date() : null,
      },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.page.created',
      resourceType: 'JournalPage',
      resourceId: saved.id,
      ipAddress: req.ip,
      metadata: { journalSlug: journal.slug, baseSlug, isCustom: true },
    });

    await this.supervisory.logActivity({
      journalId: id,
      actor: admin,
      resourceType: saved.category.toUpperCase().includes('POLICY') ? 'JOURNAL_POLICY' : 'JOURNAL_PAGE',
      resourceId: saved.id,
      resourceTitle: saved.title,
      action: 'journal.page.created',
      summary: `Created journal page "${saved.title}" (/${baseSlug})`,
    });

    await this.revalidation.revalidatePaths(
      [`/journals/${journal.slug}`, `/journals/${journal.slug}/${baseSlug}`, `/journals/${journal.slug}/policies`, '/sitemap.xml'],
      ['pages', 'journals'],
      'journal.page.created',
    );

    return { ...saved, baseSlug, sourceType: 'custom' };
  }

  @Patch(':id/pages/reorder')
  async reorderJournalPages(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reorderJournalPagesSchema)) body: z.infer<typeof reorderJournalPagesSchema>,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalSetupAccess(admin, id);
    this.supervisory.assertRoutineOrEmergency(
      admin,
      emergencyReasonFrom(req),
      'reorder journal pages',
    );
    const journal = await this.prisma.journal.findUnique({ where: { id }, select: { id: true, slug: true } });
    if (!journal) throw new NotFoundException('Journal not found');

    await this.assertPageEditable(admin, id, ['POLICY']);
    const fullSlug = (baseSlug: string) => `${journal.slug}__${baseSlug}`;
    const baseSlugs = body.items.map((item) => item.baseSlug);
    const [ownPages, sharedPages] = await Promise.all([
      this.prisma.journalPage.findMany({
        where: { slug: { in: baseSlugs.map(fullSlug) } },
        select: { id: true, slug: true },
      }),
      this.prisma.journalPage.findMany({ where: { journalId: null, slug: { in: baseSlugs } } }),
    ]);
    const ownBySlug = new Map(ownPages.map((page) => [page.slug, page.id]));
    const sharedBySlug = new Map(sharedPages.map((page) => [page.slug, page]));
    const orderBySlug = new Map(body.items.map((item) => [item.baseSlug, item.displayOrder]));
    await this.prisma.$transaction(
      Array.from(orderBySlug).flatMap(([baseSlug, displayOrder]) => {
        const ownId = ownBySlug.get(fullSlug(baseSlug));
        if (ownId) return [this.prisma.journalPage.update({ where: { id: ownId }, data: { displayOrder } })];
        const base = sharedBySlug.get(baseSlug);
        // A shared page gets its own copy for this journal, so other journals keep their order.
        return base ? [this.prisma.journalPage.create({ data: journalCopyOf(base, id, fullSlug(baseSlug), displayOrder) })] : [];
      }),
    );

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.pages.reordered',
      resourceType: 'Journal',
      resourceId: id,
      ipAddress: req.ip,
      metadata: { count: body.items.length },
    });

    await this.revalidation.revalidatePaths(
      [`/journals/${journal.slug}`, `/journals/${journal.slug}/policies`, '/sitemap.xml'],
      ['pages', 'journals'],
      'journal.pages.reordered',
    );

    return { ok: true };
  }

  @Put(':id/pages/:pageSlug')
  async upsertJournalPage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pageSlug') pageSlug: string,
    @Body(new ZodValidationPipe(updateJournalPageSchema)) body: z.infer<typeof updateJournalPageSchema>,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalSetupAccess(admin, id);
    this.supervisory.assertRoutineOrEmergency(
      admin,
      emergencyReasonFrom(req),
      'edit journal pages',
    );
    const journal = await this.prisma.journal.findUnique({ where: { id }, select: { id: true, slug: true } });
    if (!journal) throw new NotFoundException('Journal not found');
    const overrideSlug = `${journal.slug}__${pageSlug}`;
    const existing = await this.prisma.journalPage.findUnique({ where: { slug: overrideSlug } });
    const base = await this.prisma.journalPage.findFirst({ where: { journalId: null, slug: pageSlug } });
    await this.assertPageEditable(admin, id, [body.category, existing?.category, base?.category]);
    const sanitizedHtml = sanitizeCmsHtml(body.contentHtml);
    const isPublished = body.isPublished ?? true;

    if (body.headingId) {
      const heading = await this.prisma.journalNavItem.findFirst({
        where: { id: body.headingId, journalId: id, parentId: null },
        select: { id: true },
      });
      if (!heading) {
        throw new BadRequestException('Selected main navigation heading does not belong to this journal.');
      }
    }

    const saved = existing
      ? await this.prisma.journalPage.update({
          where: { id: existing.id },
          data: {
            title: body.title,
            category: body.category?.trim() || existing.category,
            summary: body.summary ?? null,
            contentHtml: sanitizedHtml,
            isPublished,
            isVisibleInNav: body.isVisibleInNav ?? existing.isVisibleInNav,
            showInFooter: body.showInFooter ?? existing.showInFooter,
            showInSitemap: body.showInSitemap ?? existing.showInSitemap,
            navigationGroup: body.navigationGroup ?? existing.navigationGroup,
            headingId: body.headingId !== undefined ? body.headingId || null : existing.headingId,
            displayOrder: Number.isFinite(body.displayOrder) ? Number(body.displayOrder) : existing.displayOrder,
            seoTitle: body.seoTitle !== undefined ? body.seoTitle?.trim() || null : existing.seoTitle,
            seoDescription: body.seoDescription !== undefined ? body.seoDescription?.trim() || null : existing.seoDescription,
            canonicalUrl: body.canonicalUrl !== undefined ? body.canonicalUrl?.trim() || null : existing.canonicalUrl,
            publishedAt: isPublished ? existing.publishedAt ?? new Date() : existing.publishedAt,
          },
        })
      : await this.prisma.journalPage.create({
          data: {
            journalId: id,
            slug: overrideSlug,
            title: body.title,
            category: body.category?.trim() || base?.category || 'POLICY',
            summary: body.summary ?? null,
            contentHtml: sanitizedHtml,
            displayOrder: Number.isFinite(body.displayOrder) ? Number(body.displayOrder) : base?.displayOrder ?? 100,
            isPublished,
            isVisibleInNav: body.isVisibleInNav ?? base?.isVisibleInNav ?? true,
            showInFooter: body.showInFooter ?? base?.showInFooter ?? false,
            showInSitemap: body.showInSitemap ?? base?.showInSitemap ?? true,
            navigationGroup: body.navigationGroup ?? base?.navigationGroup ?? 'policies',
            headingId: body.headingId || null,
            seoTitle: body.seoTitle?.trim() || null,
            seoDescription: body.seoDescription?.trim() || null,
            canonicalUrl: body.canonicalUrl?.trim() || null,
            isCustom: !base,
            publishedAt: isPublished ? new Date() : null,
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

    await this.supervisory.logActivity({
      journalId: id,
      actor: admin,
      resourceType: saved.category.toUpperCase().includes('POLICY') ? 'JOURNAL_POLICY' : 'JOURNAL_PAGE',
      resourceId: saved.id,
      resourceTitle: saved.title,
      action: 'journal.page.updated',
      summary: `Updated journal page "${saved.title}" (/${pageSlug})`,
    });

    await this.revalidation.revalidatePaths(
      [
        `/journals/${journal.slug}`,
        `/journals/${journal.slug}/${pageSlug}`,
        `/journals/${journal.slug}/policies`,
        `/journals/${journal.slug}/policies/${pageSlug}`,
        `/journals/${journal.slug}/author-guidelines`,
        '/sitemap.xml',
      ],
      ['pages', 'journals'],
      'journal.page.updated',
    );
    return saved;
  }

  @Delete(':id/pages/:pageSlug')
  async removeJournalPage(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pageSlug') pageSlug: string,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalSetupAccess(admin, id);
    this.supervisory.assertRoutineOrEmergency(
      admin,
      emergencyReasonFrom(req),
      'delete journal pages',
    );
    const journal = await this.prisma.journal.findUnique({ where: { id }, select: { id: true, slug: true } });
    if (!journal) throw new NotFoundException('Journal not found');

    const fullSlug = `${journal.slug}__${pageSlug}`;
    const existing = await this.prisma.journalPage.findFirst({
      where: { journalId: id, slug: fullSlug },
    });
    if (!existing) {
      throw new NotFoundException('No journal-specific override or custom page found to remove.');
    }
    await this.assertPageEditable(admin, id, [existing.category]);

    await this.prisma.journalPage.delete({ where: { id: existing.id } });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: existing.isCustom ? 'journal.page.deleted' : 'journal.page.override_removed',
      resourceType: 'JournalPage',
      resourceId: existing.id,
      ipAddress: req.ip,
      metadata: { journalSlug: journal.slug, pageSlug, wasCustom: existing.isCustom },
    });

    await this.revalidation.revalidatePaths(
      [
        `/journals/${journal.slug}`,
        `/journals/${journal.slug}/${pageSlug}`,
        `/journals/${journal.slug}/policies`,
        `/journals/${journal.slug}/policies/${pageSlug}`,
        '/sitemap.xml',
      ],
      ['pages', 'journals'],
      'journal.page.deleted',
    );

    return { ok: true, restoredTemplate: !existing.isCustom };
  }
}
