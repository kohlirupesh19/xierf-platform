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
import { CsrfGuard, PermissionsGuard, SessionAuthGuard } from '../auth/guards';
import { CurrentAdmin, RequirePermissions } from '../common/decorators';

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
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
  async getNavigation(@Param('journalId', ParseUUIDPipe) journalId: string) {
    const journal = await this.ensureJournal(journalId);
    const items = await this.prisma.journalNavItem.findMany({
      where: { journalId },
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return {
      data: items,
      footerConfig: journal.footerConfig ?? null,
    };
  }

  @Post('navigation/seed-defaults')
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
  async seedDefaults(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const journal = await this.ensureJournal(journalId);
    const existingCount = await this.prisma.journalNavItem.count({ where: { journalId } });
    if (existingCount > 0) {
      throw new BadRequestException('Navigation items already exist for this journal.');
    }

    const base = `/journals/${journal.slug}`;
    const defaults: Array<{ label: string; itemType: string; url: string | null; displayOrder: number }> = [
      { label: 'Journal Home', itemType: 'HOME', url: base, displayOrder: 10 },
      { label: 'About', itemType: 'SYSTEM_ROUTE', url: `${base}/about`, displayOrder: 20 },
      { label: 'Aims & Scope', itemType: 'SYSTEM_ROUTE', url: `${base}/aim-and-scope`, displayOrder: 30 },
      { label: 'Editorial Board', itemType: 'SYSTEM_ROUTE', url: `${base}/editorial-board`, displayOrder: 40 },
      { label: 'Current Issue', itemType: 'SYSTEM_ROUTE', url: `${base}/current-issue`, displayOrder: 50 },
      { label: 'Archives', itemType: 'SYSTEM_ROUTE', url: `${base}/archives`, displayOrder: 60 },
      { label: 'Articles', itemType: 'SYSTEM_ROUTE', url: `${base}/articles`, displayOrder: 70 },
      { label: 'Author Guidelines', itemType: 'SYSTEM_ROUTE', url: `${base}/author-guidelines`, displayOrder: 80 },
      { label: 'Policies', itemType: 'DROPDOWN', url: `${base}/policies`, displayOrder: 90 },
      { label: 'APC', itemType: 'SYSTEM_ROUTE', url: `${base}/apc`, displayOrder: 100 },
      { label: 'Contact', itemType: 'SYSTEM_ROUTE', url: `${base}/contact`, displayOrder: 110 },
    ];

    const created = await this.prisma.$transaction(
      defaults.map((d) =>
        this.prisma.journalNavItem.create({
          data: {
            journalId,
            label: d.label,
            itemType: d.itemType,
            url: d.url,
            displayOrder: d.displayOrder,
            isVisible: true,
            openInNewTab: false,
          },
        }),
      ),
    );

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
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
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
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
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
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
  async reorder(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @Body() body: { items: Array<{ id: string; displayOrder: number; parentId?: string | null }> },
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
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
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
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
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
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
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
  async deleteItem(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const journal = await this.ensureJournal(journalId);
    const existing = await this.prisma.journalNavItem.findFirst({
      where: { id: itemId, journalId },
    });
    if (!existing) throw new NotFoundException('Navigation item not found.');

    await this.prisma.journalNavItem.delete({ where: { id: itemId } });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'journal.navigation.deleted',
      resourceType: 'JournalNavItem',
      resourceId: itemId,
      ipAddress: req.ip,
      metadata: { journalSlug: journal.slug, label: existing.label },
    });

    await this.revalidateJournal(journal.slug, 'journal.navigation.deleted');
    return { ok: true };
  }

  @Put('footer-config')
  @RequirePermissions(PERMISSIONS.JOURNALS_MANAGE)
  async saveFooterConfig(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @Body()
    body: {
      copyrightText?: string | null;
      customLinks?: Array<{ label: string; url: string; openInNewTab?: boolean }>;
    },
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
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
