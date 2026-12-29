import {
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
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { PERMISSIONS } from '@ijfma/shared-types';
import {
  createCallForPapersSchema,
  createSpecialIssueSchema,
  updateCallForPapersSchema,
  updatePublisherSchema,
  updateSpecialIssueSchema,
} from '@ijfma/validation';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { RevalidationService } from '../revalidation/revalidation.module';
import { CsrfGuard, PermissionsGuard, SessionAuthGuard, SuperAdminGuard } from '../auth/guards';
import { SupervisoryService } from '../supervisory/supervisory.service';
import { CurrentAdmin, RequirePermissions, type RequestAdminContext } from '../common/decorators';
import {
  JOURNAL_SCOPES,
  assertJournalScope,
  assertJournalUnchanged,
  emergencyReasonFrom,
  journalScopeWhere,
} from '../common/journal-scope';
import { assertLinkablePublicMedia } from '../common/media-ownership';
import { assertPublishOnly } from '../supervisory/approval-snapshot';
import { validateWithZod } from '../common/http';
import { buildPublicMediaUrl } from '../common/media-url';

@Controller('admin/publisher')
@UseGuards(SessionAuthGuard, CsrfGuard, PermissionsGuard)
export class PublisherAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidation: RevalidationService,
    private readonly config: ConfigService,
  ) {}

  private mediaUrl(id?: string | null) {
    const base = this.config.get<string>('API_PUBLIC_URL') || 'http://localhost:4000';
    return buildPublicMediaUrl(base, id);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.SETTINGS_READ)
  async getPublisher() {
    const pub = await this.prisma.publisher.findUnique({
      where: { id: 'default' },
      include: { logo: { select: { id: true, storageKey: true } } },
    });
    if (!pub) throw new NotFoundException('Publisher record not found');
    return {
      ...pub,
      logoUrl: this.mediaUrl(pub.logo?.id),
    };
  }

  @Patch()
  @UseGuards(SuperAdminGuard)
  @RequirePermissions(PERMISSIONS.PUBLISHER_MANAGE)
  async updatePublisher(
    @Body() body: unknown,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    const data = validateWithZod(updatePublisherSchema, body);
    const updated = await this.prisma.publisher.update({
      where: { id: 'default' },
      data,
    });
    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'publisher.updated',
      resourceType: 'Publisher',
      resourceId: 'default',
      ipAddress: req.ip,
    });
    await this.revalidation.revalidatePaths(['/', '/journals', '/about', '/contact'], ['publisher'], 'publisher.updated');
    return updated;
  }

  @Get('overview')
  @UseGuards(SuperAdminGuard)
  @RequirePermissions(PERMISSIONS.SETTINGS_READ)
  async getOverview(@Query('journalId') journalId?: string) {
    const now = new Date();
    const jFilter = journalId ? { journalId } : {};
    const [
      totalJournals,
      activeJournals,
      draftJournals,
      archivedJournals,
      totalVolumes,
      publishedIssues,
      publishedArticles,
      draftArticles,
      activeCalls,
      publishedSpecialIssues,
      recentAudit,
    ] = await Promise.all([
      this.prisma.journal.count({ where: { deletedAt: null } }),
      this.prisma.journal.count({ where: { status: 'ACTIVE', isPublic: true, deletedAt: null } }),
      this.prisma.journal.count({ where: { status: 'DRAFT', deletedAt: null } }),
      this.prisma.journal.count({ where: { status: 'ARCHIVED', deletedAt: null } }),
      this.prisma.volume.count({ where: jFilter }),
      this.prisma.issue.count({ where: { status: 'PUBLISHED', ...jFilter } }),
      this.prisma.article.count({ where: { status: 'PUBLISHED', deletedAt: null, ...jFilter } }),
      this.prisma.article.count({ where: { status: { in: ['DRAFT', 'UNDER_PREPARATION', 'READY_FOR_PUBLICATION'] }, deletedAt: null, ...jFilter } }),
      this.prisma.callForPapers.count({
        where: {
          status: 'PUBLISHED',
          deletedAt: null,
          ...jFilter,
          OR: [{ submissionDeadline: null }, { submissionDeadline: { gte: now } }],
        },
      }),
      this.prisma.specialIssue.count({ where: { status: 'PUBLISHED', deletedAt: null, ...jFilter } }),
      this.prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 8 }),
    ]);

    return {
      scopedJournalId: journalId ?? null,
      totalJournals,
      activeJournals,
      draftJournals,
      archivedJournals,
      totalVolumes,
      publishedIssues,
      publishedArticles,
      draftArticles,
      activeCalls,
      publishedSpecialIssues,
      recentAudit,
    };
  }
}

@Controller('admin/special-issues')
@UseGuards(SessionAuthGuard, CsrfGuard, PermissionsGuard)
export class SpecialIssuesAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidation: RevalidationService,
    private readonly config: ConfigService,
    private readonly supervisory: SupervisoryService,
  ) {}

  private mediaUrl(id?: string | null) {
    const base = this.config.get<string>('API_PUBLIC_URL') || 'http://localhost:4000';
    return buildPublicMediaUrl(base, id);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.SPECIAL_ISSUES_MANAGE)
  async list(@CurrentAdmin() admin: RequestAdminContext, @Query('journalId') journalId?: string) {
    const rows = await this.prisma.specialIssue.findMany({
      where: {
        deletedAt: null,
        ...journalScopeWhere(admin, JOURNAL_SCOPES.SPECIAL_ISSUES, journalId),
      },
      orderBy: [{ createdAt: 'desc' }],
      include: {
        journal: { select: { id: true, name: true, acronym: true, slug: true } },
        banner: { select: { id: true, storageKey: true } },
      },
    });
    const reviewMap = await this.supervisory.getLatestReviewMap(
      'SPECIAL_ISSUE',
      rows.map((r) => r.id),
    );
    return {
      data: rows.map((r) => ({
        ...r,
        bannerUrl: this.mediaUrl(r.banner?.id),
        supervisoryReview: reviewMap.get(r.id) ?? null,
      })),
    };
  }

  @Post()
  @RequirePermissions(PERMISSIONS.SPECIAL_ISSUES_MANAGE)
  async create(
    @Body() body: unknown,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    this.supervisory.assertRoutineOrEmergency(
      admin,
      emergencyReasonFrom(req),
      'create a special issue',
    );
    const data = validateWithZod(createSpecialIssueSchema, body);
    assertJournalScope(admin, data.journalId, JOURNAL_SCOPES.SPECIAL_ISSUES);
    await this.supervisory.assertNotRestricted(admin, data.journalId, 'SPECIAL_ISSUE');
    if (data.status === 'PUBLISHED') {
      await this.supervisory.assertMayCreatePublished(data.journalId, 'SPECIAL_ISSUE');
    }
    await assertLinkablePublicMedia(this.prisma, data.bannerFileId, { journalIds: [data.journalId], kind: 'image' });
    const conflict = await this.prisma.specialIssue.findUnique({ where: { slug: data.slug } });
    if (conflict) throw new ConflictException('Special issue slug already exists');

    const created = await this.prisma.specialIssue.create({
      data: {
        ...data,
        submissionDeadline: data.submissionDeadline ? new Date(data.submissionDeadline) : null,
        publishedAt: data.status === 'PUBLISHED' ? new Date() : null,
      },
      include: { journal: { select: { slug: true } } },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'special_issue.created',
      resourceType: 'SpecialIssue',
      resourceId: created.id,
      ipAddress: req.ip,
    });
    await this.supervisory.reviewLiveChange(
      admin,
      { journalId: created.journalId, type: 'SPECIAL_ISSUE', id: created.id, isLive: created.status === 'PUBLISHED' },
      'Published on creation.',
    );
    await this.revalidation.revalidatePaths(
      ['/', '/special-issues', `/journals/${created.journal.slug}`],
      ['special-issues', 'journals'],
      'special_issue.created',
    );
    return created;
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.SPECIAL_ISSUES_MANAGE)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.specialIssue.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) throw new NotFoundException('Special issue not found');
    assertJournalScope(admin, existing.journalId, JOURNAL_SCOPES.SPECIAL_ISSUES);
    this.supervisory.assertRoutineOrEmergency(admin, emergencyReasonFrom(req), 'modify a special issue');
    await this.supervisory.assertNotRestricted(admin, existing.journalId, 'SPECIAL_ISSUE');
    const data = validateWithZod(updateSpecialIssueSchema, body);

    assertJournalUnchanged(existing.journalId, data.journalId);
    if (data.bannerFileId !== existing.bannerFileId) {
      await assertLinkablePublicMedia(this.prisma, data.bannerFileId, {
        journalIds: [existing.journalId],
        kind: 'image',
      });
    }
    if (data.status === 'PUBLISHED' && existing.status !== 'PUBLISHED' && existing.journalId) {
      assertPublishOnly(existing, data);
      await this.supervisory.assertApprovedForPublish(
        admin,
        existing.journalId,
        'SPECIAL_ISSUE',
        id,
        emergencyReasonFrom(req),
      );
    }

    const updated = await this.prisma.specialIssue.update({
      where: { id },
      data: {
        ...data,
        submissionDeadline:
          data.submissionDeadline === undefined
            ? undefined
            : data.submissionDeadline
              ? new Date(data.submissionDeadline)
              : null,
        publishedAt:
          data.status === 'PUBLISHED' && !existing.publishedAt ? new Date() : existing.publishedAt,
      },
      include: { journal: { select: { slug: true } } },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'special_issue.updated',
      resourceType: 'SpecialIssue',
      resourceId: id,
      ipAddress: req.ip,
    });
    await this.supervisory.reviewLiveChange(
      admin,
      { journalId: updated.journalId, type: 'SPECIAL_ISSUE', id: updated.id, isLive: updated.status === 'PUBLISHED' },
      'Changed while published.',
    );
    await this.revalidation.revalidatePaths(
      ['/', '/special-issues', `/journals/${updated.journal.slug}`],
      ['special-issues', 'journals'],
      'special_issue.updated',
    );
    return updated;
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.SPECIAL_ISSUES_MANAGE)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.specialIssue.findUnique({ where: { id }, select: { journalId: true } });
    if (!existing) throw new NotFoundException('Special issue not found');
    assertJournalScope(admin, existing.journalId, JOURNAL_SCOPES.SPECIAL_ISSUES);
    await this.supervisory.assertNotRestricted(admin, existing.journalId, 'SPECIAL_ISSUE');
    await this.prisma.specialIssue.update({
      where: { id },
      data: { deletedAt: new Date(), status: 'ARCHIVED' },
    });
    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'special_issue.deleted',
      resourceType: 'SpecialIssue',
      resourceId: id,
      ipAddress: req.ip,
    });
    await this.revalidation.revalidatePaths(['/', '/special-issues'], ['special-issues'], 'special_issue.deleted');
    return { ok: true };
  }
}

@Controller('admin/calls-for-papers')
@UseGuards(SessionAuthGuard, CsrfGuard, PermissionsGuard)
export class CallsForPapersAdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly revalidation: RevalidationService,
    private readonly supervisory: SupervisoryService,
  ) {}

  @Get()
  @RequirePermissions(PERMISSIONS.CALLS_MANAGE)
  async list(@CurrentAdmin() admin: RequestAdminContext, @Query('journalId') journalId?: string) {
    const rows = await this.prisma.callForPapers.findMany({
      where: {
        deletedAt: null,
        ...journalScopeWhere(admin, JOURNAL_SCOPES.CALLS, journalId),
      },
      orderBy: [{ createdAt: 'desc' }],
      include: {
        journal: { select: { id: true, name: true, acronym: true, slug: true } },
      },
    });
    const reviewMap = await this.supervisory.getLatestReviewMap(
      'CALL_FOR_PAPERS',
      rows.map((r) => r.id),
    );
    return {
      data: rows.map((r) => ({
        ...r,
        supervisoryReview: reviewMap.get(r.id) ?? null,
      })),
    };
  }

  @Post()
  @RequirePermissions(PERMISSIONS.CALLS_MANAGE)
  async create(
    @Body() body: unknown,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    this.supervisory.assertRoutineOrEmergency(
      admin,
      emergencyReasonFrom(req),
      'create a call for papers',
    );
    const data = validateWithZod(createCallForPapersSchema, body);
    const journalId = data.journalId ?? null;
    assertJournalScope(admin, journalId, JOURNAL_SCOPES.CALLS);
    await this.supervisory.assertNotRestricted(admin, journalId, 'CALL_FOR_PAPERS');
    if (data.status === 'PUBLISHED') {
      await this.supervisory.assertMayCreatePublished(journalId, 'CALL_FOR_PAPERS');
    }
    const conflict = await this.prisma.callForPapers.findUnique({ where: { slug: data.slug } });
    if (conflict) throw new ConflictException('Call for papers slug already exists');

    const created = await this.prisma.callForPapers.create({
      data: {
        ...data,
        submissionDeadline: data.submissionDeadline ? new Date(data.submissionDeadline) : null,
        publishedAt: data.status === 'PUBLISHED' ? new Date() : null,
      },
      include: { journal: { select: { slug: true } } },
    });
    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'call_for_papers.created',
      resourceType: 'CallForPapers',
      resourceId: created.id,
      ipAddress: req.ip,
    });
    await this.supervisory.reviewLiveChange(
      admin,
      { journalId: created.journalId, type: 'CALL_FOR_PAPERS', id: created.id, isLive: created.status === 'PUBLISHED' },
      'Published on creation.',
    );
    await this.revalidation.revalidatePaths(
      ['/', '/calls-for-papers', ...(created.journal ? [`/journals/${created.journal.slug}`] : [])],
      ['calls'],
      'call_for_papers.created',
    );
    return created;
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.CALLS_MANAGE)
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.callForPapers.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) throw new NotFoundException('Call for papers not found');
    assertJournalScope(admin, existing.journalId, JOURNAL_SCOPES.CALLS);
    this.supervisory.assertRoutineOrEmergency(admin, emergencyReasonFrom(req), 'modify a call for papers');
    await this.supervisory.assertNotRestricted(admin, existing.journalId, 'CALL_FOR_PAPERS');
    const data = validateWithZod(updateCallForPapersSchema, body);

    assertJournalUnchanged(existing.journalId, data.journalId);
    if (data.status === 'PUBLISHED' && existing.status !== 'PUBLISHED' && existing.journalId) {
      assertPublishOnly(existing, data);
      await this.supervisory.assertApprovedForPublish(
        admin,
        existing.journalId,
        'CALL_FOR_PAPERS',
        id,
        emergencyReasonFrom(req),
      );
    }

    const updated = await this.prisma.callForPapers.update({
      where: { id },
      data: {
        ...data,
        submissionDeadline:
          data.submissionDeadline === undefined
            ? undefined
            : data.submissionDeadline
              ? new Date(data.submissionDeadline)
              : null,
        publishedAt:
          data.status === 'PUBLISHED' && !existing.publishedAt ? new Date() : existing.publishedAt,
      },
      include: { journal: { select: { slug: true } } },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'call_for_papers.updated',
      resourceType: 'CallForPapers',
      resourceId: id,
      ipAddress: req.ip,
    });
    await this.supervisory.reviewLiveChange(
      admin,
      { journalId: updated.journalId, type: 'CALL_FOR_PAPERS', id: updated.id, isLive: updated.status === 'PUBLISHED' },
      'Changed while published.',
    );
    await this.revalidation.revalidatePaths(
      ['/', '/calls-for-papers', ...(updated.journal ? [`/journals/${updated.journal.slug}`] : [])],
      ['calls'],
      'call_for_papers.updated',
    );
    return updated;
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.CALLS_MANAGE)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.callForPapers.findUnique({ where: { id }, select: { journalId: true } });
    if (!existing) throw new NotFoundException('Call for papers not found');
    assertJournalScope(admin, existing.journalId, JOURNAL_SCOPES.CALLS);
    await this.supervisory.assertNotRestricted(admin, existing.journalId, 'CALL_FOR_PAPERS');
    await this.prisma.callForPapers.update({
      where: { id },
      data: { deletedAt: new Date(), status: 'ARCHIVED' },
    });
    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'call_for_papers.deleted',
      resourceType: 'CallForPapers',
      resourceId: id,
      ipAddress: req.ip,
    });
    await this.revalidation.revalidatePaths(['/', '/calls-for-papers'], ['calls'], 'call_for_papers.deleted');
    return { ok: true };
  }
}
