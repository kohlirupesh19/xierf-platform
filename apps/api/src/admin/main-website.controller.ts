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
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { PERMISSIONS } from '@ijfma/shared-types';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { RevalidationService } from '../revalidation/revalidation.module';
import { CsrfGuard, PermissionsGuard, SessionAuthGuard, SuperAdminGuard } from '../auth/guards';
import { CurrentAdmin, RequirePermissions } from '../common/decorators';
import { sanitizeCmsHtml } from '../common/security';

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

@Controller('admin/main-website/policies')
@UseGuards(SessionAuthGuard, CsrfGuard, PermissionsGuard, SuperAdminGuard)
export class MainWebsiteAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidation: RevalidationService,
  ) {}

  private async revalidateMainSite(slug: string, reason: string) {
    await this.revalidation.revalidatePaths(
      ['/', '/about', `/policies/${slug}`, '/sitemap.xml'],
      ['pages', 'publisher'],
      reason,
    );
  }

  @Get()
  @RequirePermissions(PERMISSIONS.PAGES_MANAGE)
  async listPolicies() {
    const rows = await this.prisma.journalPage.findMany({
      where: { journalId: null, scope: 'MAIN_WEBSITE' },
      orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }],
    });
    return { data: rows };
  }

  @Post()
  @RequirePermissions(PERMISSIONS.PAGES_MANAGE)
  async createPolicy(
    @Body()
    body: {
      title: string;
      slug?: string;
      summary?: string | null;
      category?: string;
      contentHtml: string;
      isPublished?: boolean;
      displayOrder?: number;
      seoTitle?: string | null;
      seoDescription?: string | null;
      canonicalUrl?: string | null;
    },
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const title = (body.title || '').trim();
    if (title.length < 2) throw new BadRequestException('Policy title must be at least 2 characters.');

    const slug = slugify(body.slug?.trim() || title);
    if (!slug) throw new BadRequestException('A valid URL slug is required.');

    const exists = await this.prisma.journalPage.findUnique({ where: { slug }, select: { id: true } });
    if (exists) throw new ConflictException(`A page or policy with slug "${slug}" already exists.`);

    const isPublished = body.isPublished ?? false;
    const saved = await this.prisma.journalPage.create({
      data: {
        journalId: null,
        scope: 'MAIN_WEBSITE',
        slug,
        title,
        category: body.category?.trim() || 'Institutional Policy',
        summary: body.summary?.trim() || null,
        contentHtml: sanitizeCmsHtml(body.contentHtml || ''),
        seoTitle: body.seoTitle?.trim() || null,
        seoDescription: body.seoDescription?.trim() || null,
        canonicalUrl: body.canonicalUrl?.trim() || null,
        displayOrder: Number.isFinite(body.displayOrder) ? Number(body.displayOrder) : 50,
        isPublished,
        isVisibleInNav: true,
        showInFooter: true,
        showInSitemap: true,
        navigationGroup: 'main-site-policy',
        isCustom: true,
        publishedAt: isPublished ? new Date() : null,
      },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'main_website.policy.created',
      resourceType: 'MainWebsitePolicy',
      resourceId: saved.id,
      ipAddress: req.ip,
      metadata: { slug: saved.slug, isPublished },
    });

    await this.revalidateMainSite(saved.slug, 'main_website.policy.created');
    return saved;
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.PAGES_MANAGE)
  async updatePolicy(
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    body: {
      title?: string;
      slug?: string;
      summary?: string | null;
      category?: string;
      contentHtml?: string;
      isPublished?: boolean;
      displayOrder?: number;
      seoTitle?: string | null;
      seoDescription?: string | null;
      canonicalUrl?: string | null;
    },
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const existing = await this.prisma.journalPage.findFirst({
      where: { id, journalId: null, scope: 'MAIN_WEBSITE' },
    });
    if (!existing) throw new NotFoundException('Main website policy not found.');

    const nextSlug = body.slug !== undefined ? slugify(body.slug) : existing.slug;
    if (!nextSlug) throw new BadRequestException('A valid URL slug is required.');
    if (nextSlug !== existing.slug) {
      const collision = await this.prisma.journalPage.findFirst({
        where: { slug: nextSlug, id: { not: id } },
        select: { id: true },
      });
      if (collision) throw new ConflictException(`Slug "${nextSlug}" is already in use.`);
    }

    const isPublished = body.isPublished !== undefined ? Boolean(body.isPublished) : existing.isPublished;
    const saved = await this.prisma.journalPage.update({
      where: { id },
      data: {
        ...(body.title !== undefined ? { title: body.title.trim() || existing.title } : {}),
        slug: nextSlug,
        ...(body.summary !== undefined ? { summary: body.summary?.trim() || null } : {}),
        ...(body.category !== undefined ? { category: body.category?.trim() || 'Institutional Policy' } : {}),
        ...(body.contentHtml !== undefined ? { contentHtml: sanitizeCmsHtml(body.contentHtml) } : {}),
        ...(body.seoTitle !== undefined ? { seoTitle: body.seoTitle?.trim() || null } : {}),
        ...(body.seoDescription !== undefined ? { seoDescription: body.seoDescription?.trim() || null } : {}),
        ...(body.canonicalUrl !== undefined ? { canonicalUrl: body.canonicalUrl?.trim() || null } : {}),
        ...(Number.isFinite(body.displayOrder) ? { displayOrder: Number(body.displayOrder) } : {}),
        isPublished,
        publishedAt: isPublished ? existing.publishedAt ?? new Date() : existing.publishedAt,
      },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'main_website.policy.updated',
      resourceType: 'MainWebsitePolicy',
      resourceId: saved.id,
      ipAddress: req.ip,
      metadata: { slug: saved.slug, isPublished },
    });

    await this.revalidateMainSite(existing.slug, 'main_website.policy.updated');
    if (saved.slug !== existing.slug) {
      await this.revalidateMainSite(saved.slug, 'main_website.policy.updated');
    }
    return saved;
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.PAGES_MANAGE)
  async deletePolicy(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const existing = await this.prisma.journalPage.findFirst({
      where: { id, journalId: null, scope: 'MAIN_WEBSITE' },
    });
    if (!existing) throw new NotFoundException('Main website policy not found.');

    await this.prisma.journalPage.delete({ where: { id } });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'main_website.policy.deleted',
      resourceType: 'MainWebsitePolicy',
      resourceId: id,
      ipAddress: req.ip,
      metadata: { slug: existing.slug },
    });

    await this.revalidateMainSite(existing.slug, 'main_website.policy.deleted');
    return { ok: true };
  }
}
