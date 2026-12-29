import {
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
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { assertSuperAdmin, SuperAdminGuard } from '../auth/guards';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { z } from 'zod';
import { EDITORIAL_ROLE_ORDER, PERMISSIONS } from '@ijfma/shared-types';
import {
  createAnnouncementSchema,
  createEditorialMemberSchema,
  createPageSchema,
  editorialAssignmentSchema,
  reorderEditorialMembersSchema,
  updateAnnouncementSchema,
  updateEditorialMemberSchema,
  updateJournalSettingsSchema,
  updatePageSchema,
} from '@ijfma/validation';
import {
  CurrentAdmin,
  RequirePermissions,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { buildPublicMediaUrl } from '../common/media-url';
import { sanitizeCmsHtml } from '../common/security';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import {
  JOURNAL_SCOPES,
  accessibleJournalIds,
  assertJournalScope,
  journalScopeWhere,
} from '../common/journal-scope';
import { assertLinkablePublicMedia } from '../common/media-ownership';
import { RevalidationService } from '../revalidation/revalidation.module';

// --- Editorial Board ---

const assignMemberSchema = editorialAssignmentSchema
  .pick({ journalId: true })
  .extend({
    memberId: z.string().uuid(),
    role: editorialAssignmentSchema.shape.role.optional(),
    displayOrder: z.coerce.number().int().min(0).optional(),
    isPublished: z.boolean().optional(),
  });
type AssignMemberInput = z.infer<typeof assignMemberSchema>;

const MEMBER_CREATED_ACTION = 'editorial.member_created';

@Controller('admin/editorial-board')
@RequirePermissions(PERMISSIONS.EDITORIAL_MANAGE)
export class EditorialBoardController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidation: RevalidationService,
    private readonly config: ConfigService,
  ) {}

  private getApiBaseUrl(): string {
    return this.config.get<string>('API_PUBLIC_URL') || `http://localhost:${this.config.get<string>('PORT') || 4000}`;
  }

  /**
   * Board profiles are shared. Journal staff may change one only when every appointment is on their own
   * journals; a profile without appointments belongs to the publisher, or to the person who just created it.
   */
  private async assertManagesMembers(actor: RequestAdminContext, memberIds: string[]): Promise<void> {
    const accessibleIds = accessibleJournalIds(actor, JOURNAL_SCOPES.EDITORIAL_BOARD);
    if (accessibleIds === null) return;
    const ids = Array.from(new Set(memberIds));
    const appointments = await this.prisma.journalEditorialAssignment.findMany({
      where: { memberId: { in: ids } },
      select: { memberId: true, journalId: true },
    });
    if (accessibleIds.length === 0 || appointments.some((a) => !accessibleIds.includes(a.journalId))) {
      throw new ForbiddenException(
        'This board member also serves on a journal you do not manage. Ask a publisher administrator to make the change.',
      );
    }
    const appointed = new Set(appointments.map((a) => a.memberId));
    const unappointed = ids.filter((id) => !appointed.has(id));
    if (unappointed.length === 0) return;
    const createdByActor = await this.prisma.auditLog.findMany({
      where: { actorId: actor.id, action: MEMBER_CREATED_ACTION, resourceId: { in: unappointed } },
      select: { resourceId: true },
    });
    if (new Set(createdByActor.map((entry) => entry.resourceId)).size !== unappointed.length) {
      throw new ForbiddenException('This profile belongs to the publisher. Ask a publisher administrator to make the change.');
    }
  }

  @Get()
  async list(@CurrentAdmin() actor: RequestAdminContext, @Query('journalId') journalId?: string) {
    const base = this.getApiBaseUrl();
    if (journalId) {
      assertJournalScope(actor, journalId, JOURNAL_SCOPES.EDITORIAL_BOARD);
      const assignments = await this.prisma.journalEditorialAssignment.findMany({
        where: { journalId, member: { deletedAt: null } },
        orderBy: [{ displayOrder: 'asc' }],
        include: {
          member: true,
          journal: { select: { id: true, acronym: true, slug: true, name: true } },
        },
      });
      assignments.sort(
        (a, b) =>
          EDITORIAL_ROLE_ORDER.indexOf(a.role) - EDITORIAL_ROLE_ORDER.indexOf(b.role) ||
          a.displayOrder - b.displayOrder,
      );
      return {
        data: assignments.map((a) => ({
          ...a.member,
          role: a.role,
          displayOrder: a.displayOrder,
          isActive: a.isActive,
          isPublished: a.isPublished,
          assignmentId: a.id,
          journalId: a.journalId,
          journal: a.journal,
          photoUrl: buildPublicMediaUrl(base, a.member.photoFileId),
          createdAt: a.member.createdAt.toISOString(),
          updatedAt: a.member.updatedAt.toISOString(),
        })),
      };
    }

    const accessibleIds = accessibleJournalIds(actor, JOURNAL_SCOPES.EDITORIAL_BOARD);
    const members = await this.prisma.editorialBoardMember.findMany({
      where: {
        deletedAt: null,
        ...(accessibleIds === null ? {} : { assignments: { some: { journalId: { in: accessibleIds } } } }),
      },
      orderBy: [{ displayOrder: 'asc' }, { fullName: 'asc' }],
      include: {
        assignments: {
          ...(accessibleIds === null ? {} : { where: { journalId: { in: accessibleIds } } }),
          include: { journal: { select: { id: true, acronym: true, slug: true, name: true } } },
        },
      },
    });
    members.sort(
      (a, b) =>
        EDITORIAL_ROLE_ORDER.indexOf(a.role) - EDITORIAL_ROLE_ORDER.indexOf(b.role) ||
        a.displayOrder - b.displayOrder,
    );
    return {
      data: members.map((m) => ({
        ...m,
        photoUrl: buildPublicMediaUrl(base, m.photoFileId),
        createdAt: m.createdAt.toISOString(),
        updatedAt: m.updatedAt.toISOString(),
      })),
    };
  }

  @Post('assignments')
  async assignToJournal(
    @Body(new ZodValidationPipe(assignMemberSchema)) body: AssignMemberInput,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalScope(actor, body.journalId, JOURNAL_SCOPES.EDITORIAL_BOARD);
    await this.assertManagesMembers(actor, [body.memberId]);
    const member = await this.prisma.editorialBoardMember.findFirst({
      where: { id: body.memberId, deletedAt: null },
    });
    if (!member) throw new NotFoundException('Editorial member not found');
    const journal = await this.prisma.journal.findUnique({ where: { id: body.journalId } });
    if (!journal) throw new NotFoundException('Journal not found');

    const saved = await this.prisma.journalEditorialAssignment.upsert({
      where: { journalId_memberId: { journalId: body.journalId, memberId: body.memberId } },
      update: {
        role: body.role ?? member.role,
        displayOrder: body.displayOrder ?? 0,
        isPublished: body.isPublished ?? true,
        isActive: true,
      },
      create: {
        journalId: body.journalId,
        memberId: body.memberId,
        role: body.role ?? member.role,
        displayOrder: body.displayOrder ?? 0,
        isPublished: body.isPublished ?? true,
        isActive: true,
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'editorial.assigned_to_journal',
      resourceType: 'journal_editorial_assignment',
      resourceId: saved.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { journalSlug: journal.slug, memberName: member.fullName, role: saved.role },
    });
    await this.revalidation.revalidatePaths(
      [`/journals/${journal.slug}`, `/journals/${journal.slug}/editorial-board`, '/editorial-team'],
      ['editorial', 'journals'],
      'editorial_member.updated',
    );
    return saved;
  }

  @Delete('assignments/:journalId/:memberId')
  async unassignFromJournal(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertJournalScope(actor, journalId, JOURNAL_SCOPES.EDITORIAL_BOARD);
    const journal = await this.prisma.journal.findUnique({ where: { id: journalId }, select: { slug: true } });
    await this.prisma.journalEditorialAssignment.deleteMany({ where: { journalId, memberId } });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'editorial.unassigned_from_journal',
      resourceType: 'journal_editorial_assignment',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { journalId, memberId },
    });
    if (journal) {
      await this.revalidation.revalidatePaths(
        [`/journals/${journal.slug}`, `/journals/${journal.slug}/editorial-board`],
        ['editorial', 'journals'],
        'editorial_member.updated',
      );
    }
    return { ok: true };
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(createEditorialMemberSchema))
    body: Prisma.EditorialBoardMemberUncheckedCreateInput,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const accessibleIds = accessibleJournalIds(actor, JOURNAL_SCOPES.EDITORIAL_BOARD);
    if (accessibleIds?.length === 0) {
      throw new ForbiddenException('You do not manage an editorial board on any journal.');
    }
    await assertLinkablePublicMedia(this.prisma, body.photoFileId, { journalIds: accessibleIds, kind: 'image' });
    const created = await this.prisma.editorialBoardMember.create({ data: body });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: MEMBER_CREATED_ACTION,
      resourceType: 'editorial_board_member',
      resourceId: created.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { fullName: created.fullName, role: created.role },
    });
    await this.revalidation.revalidatePaths(['/', '/editorial-team'], ['editorial'], 'editorial_member.updated');
    return created;
  }

  @Patch('reorder')
  async reorder(
    @Body(new ZodValidationPipe(reorderEditorialMembersSchema))
    body: { orderedIds: string[] },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    await this.assertManagesMembers(actor, body.orderedIds);
    await this.prisma.$transaction(
      body.orderedIds.map((id, idx) =>
        this.prisma.editorialBoardMember.update({
          where: { id },
          data: { displayOrder: idx },
        }),
      ),
    );
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'editorial.reordered',
      resourceType: 'editorial_board_member',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
    await this.revalidation.revalidatePaths(['/', '/editorial-team'], ['editorial'], 'editorial_member.updated');
    return { reordered: true };
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateEditorialMemberSchema))
    body: Prisma.EditorialBoardMemberUncheckedUpdateInput,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    await this.assertManagesMembers(actor, [id]);
    const existing = await this.prisma.editorialBoardMember.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw new NotFoundException('Editorial member not found');
    if (typeof body.photoFileId === 'string' && body.photoFileId !== existing.photoFileId) {
      await assertLinkablePublicMedia(this.prisma, body.photoFileId, {
        journalIds: accessibleJournalIds(actor, JOURNAL_SCOPES.EDITORIAL_BOARD),
        kind: 'image',
      });
    }
    const updated = await this.prisma.editorialBoardMember.update({ where: { id }, data: body });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'editorial.member_updated',
      resourceType: 'editorial_board_member',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { fields: Object.keys(body) },
    });
    await this.revalidation.revalidatePaths(['/', '/editorial-team'], ['editorial'], 'editorial_member.updated');
    return updated;
  }

  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    await this.assertManagesMembers(actor, [id]);
    await this.prisma.editorialBoardMember.delete({ where: { id } });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'editorial.member_deleted',
      resourceType: 'editorial_board_member',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
    await this.revalidation.revalidatePaths(['/', '/editorial-team'], ['editorial'], 'editorial_member.updated');
    return { deleted: true };
  }
}

// --- CMS Pages ---

@Controller('admin/pages')
@UseGuards(SuperAdminGuard)
@RequirePermissions(PERMISSIONS.PAGES_MANAGE)
export class PagesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidation: RevalidationService,
  ) {}

  @Get()
  async list() {
    const pages = await this.prisma.journalPage.findMany({
      orderBy: [{ category: 'asc' }, { displayOrder: 'asc' }, { title: 'asc' }],
    });
    return {
      data: pages.map((p) => ({
        ...p,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
    };
  }

  @Get(':id')
  async getOne(@Param('id', ParseUUIDPipe) id: string) {
    const page = await this.prisma.journalPage.findUnique({ where: { id } });
    if (!page) throw new NotFoundException('Page not found');
    return page;
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(createPageSchema))
    body: {
      slug: string;
      title: string;
      category: 'ABOUT' | 'ETHICS' | 'AUTHOR' | 'POLICY' | 'GENERAL';
      summary?: string | null;
      contentHtml: string;
      seoTitle?: string | null;
      seoDescription?: string | null;
      displayOrder: number;
      isPublished: boolean;
    },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.journalPage.findUnique({ where: { slug: body.slug } });
    if (existing) throw new ConflictException(`A page with slug "${body.slug}" already exists.`);

    const created = await this.prisma.journalPage.create({
      data: {
        ...body,
        // Without this the page would default to a journal scope with no journal, visible nowhere.
        scope: 'MAIN_WEBSITE',
        contentHtml: sanitizeCmsHtml(body.contentHtml),
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'page.created',
      resourceType: 'journal_page',
      resourceId: created.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { slug: created.slug },
    });
    await this.revalidation.revalidatePaths([
      '/',
      '/about',
      '/author-guidelines',
      '/manuscript-preparation',
      '/sitemap.xml',
      `/policies/${created.slug}`,
    ]);
    return created;
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updatePageSchema))
    body: Record<string, unknown>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.journalPage.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Page not found');

    const data: Record<string, unknown> = { ...body };
    if (typeof body.contentHtml === 'string') {
      data.contentHtml = sanitizeCmsHtml(body.contentHtml);
    }

    const updated = await this.prisma.journalPage.update({ where: { id }, data });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'page.updated',
      resourceType: 'journal_page',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { slug: updated.slug, fields: Object.keys(body) },
    });
    const paths = new Set([
      '/',
      '/about',
      '/author-guidelines',
      '/manuscript-preparation',
      '/sitemap.xml',
      `/policies/${existing.slug}`,
      `/policies/${updated.slug}`,
    ]);
    await this.revalidation.revalidatePaths(Array.from(paths));
    return updated;
  }

  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertSuperAdmin(actor);
    const page = await this.prisma.journalPage.findUnique({ where: { id } });
    if (!page) throw new NotFoundException('Page not found');
    await this.prisma.journalPage.delete({ where: { id } });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'page.deleted',
      resourceType: 'journal_page',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { slug: page.slug },
    });
    await this.revalidation.revalidatePaths([
      '/',
      '/about',
      '/author-guidelines',
      '/manuscript-preparation',
      '/sitemap.xml',
      `/policies/${page.slug}`,
    ]);
    return { deleted: true };
  }
}

// --- Announcements ---

@Controller('admin/announcements')
@RequirePermissions(PERMISSIONS.ANNOUNCEMENTS_MANAGE)
export class AnnouncementsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidation: RevalidationService,
    private readonly config: ConfigService,
  ) {}

  private getApiBaseUrl(): string {
    return this.config.get<string>('API_PUBLIC_URL') || `http://localhost:${this.config.get<string>('PORT') || 4000}`;
  }

  @Get()
  async list(@CurrentAdmin() actor: RequestAdminContext) {
    const base = this.getApiBaseUrl();
    const items = await this.prisma.announcement.findMany({
      where: journalScopeWhere(actor, JOURNAL_SCOPES.CALLS),
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
    });
    return {
      data: items.map((a) => ({
        ...a,
        imageUrl: buildPublicMediaUrl(base, a.imageFileId),
        startsAt: a.startsAt?.toISOString() ?? null,
        expiresAt: a.expiresAt?.toISOString() ?? null,
        createdAt: a.createdAt.toISOString(),
        updatedAt: a.updatedAt.toISOString(),
      })),
    };
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(createAnnouncementSchema))
    body: Record<string, unknown>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertSuperAdmin(actor);
    const created = await this.prisma.announcement.create({
      data: {
        type: body.type as 'CALL_FOR_PAPERS' | 'NEW_ISSUE_PUBLISHED' | 'SPECIAL_ISSUE' | 'CONFERENCE_WORKSHOP' | 'EDITORIAL_ANNOUNCEMENT' | 'SUBMISSION_DEADLINE',
        title: body.title as string,
        description: body.description as string,
        imageFileId: (body.imageFileId as string | null | undefined) ?? null,
        linkUrl: (body.linkUrl as string | null | undefined) ?? null,
        startsAt: body.startsAt ? new Date(body.startsAt as string) : null,
        expiresAt: body.expiresAt ? new Date(body.expiresAt as string) : null,
        priority: (body.priority as number) ?? 0,
        isPublished: Boolean(body.isPublished),
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'announcement.created',
      resourceType: 'announcement',
      resourceId: created.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { title: created.title },
    });
    await this.revalidation.revalidatePaths(['/', '/news'], ['announcements'], 'announcement.created');
    return created;
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateAnnouncementSchema))
    body: Record<string, unknown>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertSuperAdmin(actor);
    const updated = await this.prisma.announcement.update({
      where: { id },
      data: {
        ...(body.type !== undefined ? { type: body.type as 'EDITORIAL_ANNOUNCEMENT' } : {}),
        ...(body.title !== undefined ? { title: body.title as string } : {}),
        ...(body.description !== undefined ? { description: body.description as string } : {}),
        ...(body.imageFileId !== undefined ? { imageFileId: body.imageFileId as string | null } : {}),
        ...(body.linkUrl !== undefined ? { linkUrl: body.linkUrl as string | null } : {}),
        ...(body.startsAt !== undefined ? { startsAt: body.startsAt ? new Date(body.startsAt as string) : null } : {}),
        ...(body.expiresAt !== undefined ? { expiresAt: body.expiresAt ? new Date(body.expiresAt as string) : null } : {}),
        ...(body.priority !== undefined ? { priority: body.priority as number } : {}),
        ...(body.isPublished !== undefined ? { isPublished: body.isPublished as boolean } : {}),
      },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'announcement.updated',
      resourceType: 'announcement',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
    await this.revalidation.revalidatePaths(['/', '/news'], ['announcements'], 'announcement.updated');
    return updated;
  }

  @Delete(':id')
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertSuperAdmin(actor);
    await this.prisma.announcement.delete({ where: { id } });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'announcement.deleted',
      resourceType: 'announcement',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
    await this.revalidation.revalidatePaths(['/', '/news'], ['announcements'], 'announcement.deleted');
    return { deleted: true };
  }
}

// --- Journal Settings ---

@Controller('admin/settings')
export class SettingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidation: RevalidationService,
    private readonly config: ConfigService,
  ) {}

  private getApiBaseUrl(): string {
    return this.config.get<string>('API_PUBLIC_URL') || `http://localhost:${this.config.get<string>('PORT') || 4000}`;
  }

  @Get()
  @RequirePermissions(PERMISSIONS.SETTINGS_READ)
  async getSettings() {
    const base = this.getApiBaseUrl();
    const s = await this.prisma.journalSettings.findUnique({ where: { id: 'default' } });
    if (!s) throw new NotFoundException('Journal settings not initialized. Run seed script.');
    return {
      ...s,
      logoUrl: buildPublicMediaUrl(base, s.logoFileId),
      faviconUrl: buildPublicMediaUrl(base, s.faviconFileId),
      updatedAt: s.updatedAt.toISOString(),
    };
  }

  @Patch()
  @UseGuards(SuperAdminGuard)
  @RequirePermissions(PERMISSIONS.SETTINGS_UPDATE)
  async updateSettings(
    @Body(new ZodValidationPipe(updateJournalSettingsSchema))
    body: Record<string, unknown>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const updated = await this.prisma.journalSettings.update({
      where: { id: 'default' },
      data: body as Prisma.JournalSettingsUpdateInput,
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'settings.updated',
      resourceType: 'journal_settings',
      resourceId: 'default',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { updatedFields: Object.keys(body) },
    });
    await this.revalidation.revalidatePaths([
      '/',
      '/about',
      '/aim-and-scope',
      '/journal-information',
      '/editorial-team',
      '/current-issue',
      '/archives',
      '/special-issues',
      '/articles',
      '/author-guidelines',
      '/manuscript-preparation',
      '/submission',
      '/apc',
      '/contact',
      '/sitemap.xml',
      '/rss.xml',
    ]);
    return updated;
  }
}
