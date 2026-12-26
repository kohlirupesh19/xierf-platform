import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { PERMISSIONS } from '@ijfma/shared-types';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { RevalidationService } from '../revalidation/revalidation.module';
import { assertJournalSetupAccess, CsrfGuard, PermissionsGuard, SessionAuthGuard } from '../auth/guards';
import { CurrentAdmin, type RequestAdminContext } from '../common/decorators';
import { SupervisoryService } from '../supervisory/supervisory.service';

const VALID_ITEM_TYPES = new Set(['HOME', 'SYSTEM_ROUTE', 'PAGE', 'DROPDOWN', 'EXTERNAL_URL']);

function isSafeNavUrl(raw?: string | null): boolean {
  if (!raw) return true;
  const trimmed = raw.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

@Controller('admin/journals/:journalId')
@UseGuards(SessionAuthGuard, CsrfGuard, PermissionsGuard)
export class JournalNavigationController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidation: RevalidationService,
    private readonly supervisory: SupervisoryService,
  ) {}

  private async ensureJournal(journalId: string) {
    const journal = await this.prisma.journal.findUnique({
      where: { id: journalId },
      select: { id: true, slug: true, acronym: true, footerConfig: true },
    });
    if (!journal) throw new NotFoundException('Journal not found');
    return journal;
  }

  private async revalidateJournal(slug: string, reason: string) {
    await this.revalidation.revalidatePaths(
      [`/journals/${slug}`, `/journals/${slug}/about`, `/journals/${slug}/policies`, '/sitemap.xml'],
      ['journals', 'pages'],
      reason,
    );
  }

  private async wouldCreateCycle(journalId: string, itemId: string, proposedParentId: string | null): Promise<boolean> {
    if (!proposedParentId) return false;
    if (proposedParentId === itemId) return true;
    const rows = await this.prisma.journalNavItem.findMany({
      where: { journalId },
      select: { id: true, parentId: true },
    });
    const parentMap = new Map(rows.map((r) => [r.id, r.parentId]));
    let cursor: string | null | undefined = proposedParentId;
    let guard = 0;
    while (cursor && guard < 50) {
      if (cursor === itemId) return true;
      cursor = parentMap.get(cursor);
      guard += 1;
    }
    return false;
  }

  @Get('navigation')
  async getNavigation(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @CurrentAdmin() admin: RequestAdminContext,
  ) {
    assertJournalSetupAccess(admin, journalId);
    const journal = await this.ensureJournal(journalId);
    const [items, pageCounts] = await Promise.all([
      this.prisma.journalNavItem.findMany({
        where: { journalId },
        orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.journalPage.groupBy({
        by: ['headingId'],
        where: { journalId, headingId: { not: null } },
        _count: { _all: true },
      }),
    ]);
    const countMap = new Map(pageCounts.map((g) => [g.headingId, g._count._all]));
    return {
      data: items.map((it) => ({
        ...it,
        assignedPageCount: countMap.get(it.id) ?? 0,
      })),
      footerConfig: journal.footerConfig ?? null,
    };
  }

  @Post('navigation/seed-defaults')
  async seedDefaults(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalSetupAccess(admin, journalId);
    this.supervisory.assertRoutineOrEmergency(
      admin,
      req.headers['x-emergency-intervention'] as string | undefined,
      'modify journal navigation',
    );
    const journal = await this.ensureJournal(journalId);
    const existingCount = await this.prisma.journalNavItem.count({ where: { journalId } });
    if (existingCount > 0) {
      throw new BadRequestException('Navigation items already exist for this journal. Use resync-defaults to rebuild.');
    }
    return this.buildDefaultTree(journal, admin, req);
  }

  @Post('navigation/resync-defaults')
  async resyncDefaults(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalSetupAccess(admin, journalId);
    this.supervisory.assertRoutineOrEmergency(
      admin,
      req.headers['x-emergency-intervention'] as string | undefined,
      'reset journal navigation',
    );
    const journal = await this.ensureJournal(journalId);
    await this.prisma.journalNavItem.deleteMany({ where: { journalId } });
    return this.buildDefaultTree(journal, admin, req);
  }

  private async buildDefaultTree(
    journal: { id: string; slug: string },
    admin: { id: string; email: string },
    req: Request,
  ) {
    const journalId = journal.id;

    const base = `/journals/${journal.slug}`;

    // Fetch existing pages for this journal (templates + overrides + custom) so subpages attach under main dropdowns
    const [globalPages, journalRows] = await Promise.all([
      this.prisma.journalPage.findMany({ where: { journalId: null, isPublished: true }, orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }] }),
      this.prisma.journalPage.findMany({ where: { journalId, isPublished: true }, orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }] }),
    ]);

    const prefix = `${journal.slug}__`;
    const mergedPages = new Map<string, { slug: string; title: string; category: string; isCustom: boolean }>();
    for (const gp of globalPages) {
      mergedPages.set(gp.slug, { slug: gp.slug, title: gp.title, category: gp.category, isCustom: false });
    }
    for (const jr of journalRows) {
      const baseSlug = jr.slug.startsWith(prefix) ? jr.slug.slice(prefix.length) : jr.slug;
      mergedPages.set(baseSlug, { slug: baseSlug, title: jr.title, category: jr.category, isCustom: jr.isCustom });
    }

    const isPolicyPage = (p: { slug: string; category: string }) => {
      const cat = (p.category || '').toUpperCase();
      return cat === 'POLICY' || cat === 'ETHICS' || cat.includes('POLICY') || cat.includes('ETHIC') || p.slug.includes('policy') || p.slug.includes('ethics');
    };

    const BUILT_IN_SKIP = new Set([
      'about-the-journal',
      'about',
      'aim-and-scope',
      'aims-and-scope',
      'editorial-board',
      'current-issue',
      'archives',
      'articles',
      'author-guidelines',
      'apc',
      'contact',
      'submission',
    ]);

    // 1. Create clean Level-1 Main Navigation Headings (pure dropdown containers, zero standalone empty pages!)
    const hAbout = await this.prisma.journalNavItem.create({
      data: { journalId, label: 'About', itemType: 'DROPDOWN', url: null, displayOrder: 10, isVisible: true },
    });
    const hPublication = await this.prisma.journalNavItem.create({
      data: { journalId, label: 'Publication', itemType: 'DROPDOWN', url: null, displayOrder: 20, isVisible: true },
    });
    const hEditorial = await this.prisma.journalNavItem.create({
      data: { journalId, label: 'Editorial', itemType: 'DROPDOWN', url: null, displayOrder: 30, isVisible: true },
    });
    const hAuthors = await this.prisma.journalNavItem.create({
      data: { journalId, label: 'Author Resources', itemType: 'DROPDOWN', url: null, displayOrder: 40, isVisible: true },
    });
    const hPolicies = await this.prisma.journalNavItem.create({
      data: { journalId, label: 'Policies', itemType: 'DROPDOWN', url: null, displayOrder: 50, isVisible: true },
    });

    const created: any[] = [hAbout, hPublication, hEditorial, hAuthors, hPolicies];

    // 2. Attach existing functional system routes inside their proper headings (keeps all live DB features intact)
    const systemLinks = [
      { label: 'Journal Home', itemType: 'HOME', url: base, parentId: hAbout.id, displayOrder: 5 },
      { label: 'About the Journal', itemType: 'SYSTEM_ROUTE', url: `${base}/about`, parentId: hAbout.id, displayOrder: 10 },
      { label: 'Aims & Scope', itemType: 'SYSTEM_ROUTE', url: `${base}/aim-and-scope`, parentId: hAbout.id, displayOrder: 20 },
      { label: 'Contact', itemType: 'SYSTEM_ROUTE', url: `${base}/contact`, parentId: hAbout.id, displayOrder: 90 },
      { label: 'Current Issue', itemType: 'SYSTEM_ROUTE', url: `${base}/current-issue`, parentId: hPublication.id, displayOrder: 10 },
      { label: 'Archives', itemType: 'SYSTEM_ROUTE', url: `${base}/archives`, parentId: hPublication.id, displayOrder: 20 },
      { label: 'Articles', itemType: 'SYSTEM_ROUTE', url: `${base}/articles`, parentId: hPublication.id, displayOrder: 30 },
      { label: 'Editorial Board', itemType: 'SYSTEM_ROUTE', url: `${base}/editorial-board`, parentId: hEditorial.id, displayOrder: 10 },
      { label: 'Author Guidelines', itemType: 'SYSTEM_ROUTE', url: `${base}/author-guidelines`, parentId: hAuthors.id, displayOrder: 10 },
      { label: 'APC', itemType: 'SYSTEM_ROUTE', url: `${base}/apc`, parentId: hAuthors.id, displayOrder: 20 },
      { label: 'Submission Info', itemType: 'SYSTEM_ROUTE', url: `${base}/submission`, parentId: hAuthors.id, displayOrder: 30 },
    ];

    for (const s of systemLinks) {
      const child = await this.prisma.journalNavItem.create({
        data: { journalId, ...s, isVisible: true },
      });
      created.push(child);
    }

    // 3. Assign existing journal-specific pages directly via headingId (single source of truth — NO duplicate nav rows!)
    const isAuthorPage = (p: { slug: string; category: string }) => {
      const cat = (p.category || '').toUpperCase();
      return cat.includes('AUTHOR') || p.slug.includes('manuscript') || p.slug.includes('workflow') || p.slug.includes('submission');
    };

    for (const jr of journalRows) {
      const baseSlug = jr.slug.startsWith(prefix) ? jr.slug.slice(prefix.length) : jr.slug;
      const targetHeadingId = isPolicyPage({ slug: baseSlug, category: jr.category })
        ? hPolicies.id
        : isAuthorPage({ slug: baseSlug, category: jr.category })
          ? hAuthors.id
          : hAbout.id;

      await this.prisma.journalPage.update({
        where: { id: jr.id },
        data: { headingId: targetHeadingId },
      });
    }

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.navigation.seeded',
      resourceType: 'Journal',
      resourceId: journalId,
      ipAddress: req.ip,
      metadata: { count: created.length },
    });

    await this.revalidateJournal(journal.slug, 'journal.navigation.seeded');
    return { data: created };
  }

  @Post('navigation')
  async createItem(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @Body()
    body: {
      label: string;
      itemType?: string;
      url?: string | null;
      pageSlug?: string | null;
      parentId?: string | null;
      displayOrder?: number;
      isVisible?: boolean;
      openInNewTab?: boolean;
    },
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalSetupAccess(admin, journalId);
    this.supervisory.assertRoutineOrEmergency(
      admin,
      req.headers['x-emergency-intervention'] as string | undefined,
      'create journal navigation items',
    );
    const journal = await this.ensureJournal(journalId);
    const label = (body.label || '').trim();
    if (!label) throw new BadRequestException('Navigation label is required.');

    const itemType = VALID_ITEM_TYPES.has(body.itemType || '') ? String(body.itemType) : 'PAGE';
    if (!isSafeNavUrl(body.url)) {
      throw new BadRequestException('URL must start with "/", "https://", "http://", or "mailto:".');
    }

    if (body.parentId) {
      const parent = await this.prisma.journalNavItem.findFirst({
        where: { id: body.parentId, journalId },
        select: { id: true },
      });
      if (!parent) throw new BadRequestException('Parent navigation item not found in this journal.');
    }

    const created = await this.prisma.journalNavItem.create({
      data: {
        journalId,
        label,
        itemType,
        url: body.url?.trim() || null,
        pageSlug: body.pageSlug?.trim() || null,
        parentId: body.parentId || null,
        displayOrder: Number.isFinite(body.displayOrder) ? Number(body.displayOrder) : 200,
        isVisible: body.isVisible ?? true,
        openInNewTab: body.openInNewTab ?? false,
      },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.navigation.created',
      resourceType: 'JournalNavItem',
      resourceId: created.id,
      ipAddress: req.ip,
      metadata: { journalSlug: journal.slug, label: created.label, itemType },
    });

    await this.revalidateJournal(journal.slug, 'journal.navigation.created');
    return created;
  }

  @Patch('navigation/reorder')
  async reorder(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @Body() body: { items: Array<{ id: string; displayOrder: number; parentId?: string | null }> },
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalSetupAccess(admin, journalId);
    this.supervisory.assertRoutineOrEmergency(
      admin,
      req.headers['x-emergency-intervention'] as string | undefined,
      'reorder journal navigation',
    );
    const journal = await this.ensureJournal(journalId);
    if (!Array.isArray(body?.items) || body.items.length === 0) {
      throw new BadRequestException('Items array is required.');
    }

    for (const item of body.items) {
      if (item.parentId !== undefined && (await this.wouldCreateCycle(journalId, item.id, item.parentId))) {
        throw new BadRequestException('Cannot nest a navigation item inside itself or its descendant.');
      }
      await this.prisma.journalNavItem.updateMany({
        where: { id: item.id, journalId },
        data: {
          displayOrder: item.displayOrder,
          ...(item.parentId !== undefined ? { parentId: item.parentId || null } : {}),
        },
      });
    }

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.navigation.reordered',
      resourceType: 'Journal',
      resourceId: journalId,
      ipAddress: req.ip,
      metadata: { count: body.items.length },
    });

    await this.revalidateJournal(journal.slug, 'journal.navigation.reordered');
    return { ok: true };
  }

  @Patch('navigation/:itemId')
  async updateItem(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body()
    body: {
      label?: string;
      itemType?: string;
      url?: string | null;
      pageSlug?: string | null;
      parentId?: string | null;
      displayOrder?: number;
      isVisible?: boolean;
      openInNewTab?: boolean;
    },
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalSetupAccess(admin, journalId);
    this.supervisory.assertRoutineOrEmergency(
      admin,
      req.headers['x-emergency-intervention'] as string | undefined,
      'update journal navigation',
    );
    const journal = await this.ensureJournal(journalId);
    const existing = await this.prisma.journalNavItem.findFirst({
      where: { id: itemId, journalId },
    });
    if (!existing) throw new NotFoundException('Navigation item not found.');

    if (body.url !== undefined && !isSafeNavUrl(body.url)) {
      throw new BadRequestException('URL must start with "/", "https://", "http://", or "mailto:".');
    }

    if (body.parentId !== undefined) {
      if (body.parentId) {
        const parent = await this.prisma.journalNavItem.findFirst({
          where: { id: body.parentId, journalId },
          select: { id: true },
        });
        if (!parent) throw new BadRequestException('Parent item not found in this journal.');
      }
      if (await this.wouldCreateCycle(journalId, itemId, body.parentId || null)) {
        throw new BadRequestException('Cannot nest a navigation item inside itself or its descendant.');
      }
    }

    const updated = await this.prisma.journalNavItem.update({
      where: { id: itemId },
      data: {
        ...(body.label !== undefined ? { label: body.label.trim() || existing.label } : {}),
        ...(body.itemType && VALID_ITEM_TYPES.has(body.itemType) ? { itemType: body.itemType } : {}),
        ...(body.url !== undefined ? { url: body.url?.trim() || null } : {}),
        ...(body.pageSlug !== undefined ? { pageSlug: body.pageSlug?.trim() || null } : {}),
        ...(body.parentId !== undefined ? { parentId: body.parentId || null } : {}),
        ...(Number.isFinite(body.displayOrder) ? { displayOrder: Number(body.displayOrder) } : {}),
        ...(body.isVisible !== undefined ? { isVisible: Boolean(body.isVisible) } : {}),
        ...(body.openInNewTab !== undefined ? { openInNewTab: Boolean(body.openInNewTab) } : {}),
      },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.navigation.updated',
      resourceType: 'JournalNavItem',
      resourceId: itemId,
      ipAddress: req.ip,
      metadata: { journalSlug: journal.slug, label: updated.label },
    });

    await this.revalidateJournal(journal.slug, 'journal.navigation.updated');
    return updated;
  }

  @Delete('navigation/:itemId')
  async deleteItem(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body()
    body: { reassignToHeadingId?: string | null; unassignToDraft?: boolean } | undefined,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalSetupAccess(admin, journalId);
    this.supervisory.assertRoutineOrEmergency(
      admin,
      req.headers['x-emergency-intervention'] as string | undefined,
      'delete journal navigation items',
    );
    const journal = await this.ensureJournal(journalId);
    const existing = await this.prisma.journalNavItem.findFirst({
      where: { id: itemId, journalId },
    });
    if (!existing) throw new NotFoundException('Navigation item not found.');

    const assignedPageCount = await this.prisma.journalPage.count({
      where: { journalId, headingId: itemId },
    });

    if (assignedPageCount > 0) {
      if (body?.reassignToHeadingId) {
        const target = await this.prisma.journalNavItem.findFirst({
          where: { id: body.reassignToHeadingId, journalId, parentId: null },
          select: { id: true },
        });
        if (!target || target.id === itemId) {
          throw new BadRequestException('Invalid destination heading.');
        }
        await this.prisma.journalPage.updateMany({
          where: { journalId, headingId: itemId },
          data: { headingId: target.id },
        });
      } else if (body?.unassignToDraft) {
        await this.prisma.journalPage.updateMany({
          where: { journalId, headingId: itemId },
          data: { headingId: null, isPublished: false },
        });
      } else {
        throw new BadRequestException({
          message: `This heading has ${assignedPageCount} assigned custom page(s). Choose whether to move them to another heading or unassign them to Draft before deleting.`,
          assignedPageCount,
        });
      }
    }

    await this.prisma.journalNavItem.delete({ where: { id: itemId } });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.navigation.deleted',
      resourceType: 'JournalNavItem',
      resourceId: itemId,
      ipAddress: req.ip,
      metadata: { journalSlug: journal.slug, label: existing.label, assignedPageCount },
    });

    await this.revalidateJournal(journal.slug, 'journal.navigation.deleted');
    return { ok: true, affectedPages: assignedPageCount };
  }

  @Put('footer-config')
  async saveFooterConfig(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @Body()
    body: {
      copyrightText?: string | null;
      customLinks?: Array<{ label: string; url: string; openInNewTab?: boolean }>;
    },
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalSetupAccess(admin, journalId);
    this.supervisory.assertRoutineOrEmergency(
      admin,
      req.headers['x-emergency-intervention'] as string | undefined,
      'update journal footer configuration',
    );
    const journal = await this.ensureJournal(journalId);
    const safeLinks = Array.isArray(body.customLinks)
      ? body.customLinks
          .filter((l) => l?.label?.trim() && isSafeNavUrl(l?.url))
          .map((l) => ({
            label: l.label.trim(),
            url: l.url.trim(),
            openInNewTab: Boolean(l.openInNewTab),
          }))
      : [];

    const footerConfig = {
      copyrightText: body.copyrightText?.trim() || null,
      customLinks: safeLinks,
    };

    await this.prisma.journal.update({
      where: { id: journalId },
      data: { footerConfig },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.footer.updated',
      resourceType: 'Journal',
      resourceId: journalId,
      ipAddress: req.ip,
      metadata: { linkCount: safeLinks.length },
    });

    await this.revalidateJournal(journal.slug, 'journal.footer.updated');
    return { footerConfig };
  }
}
