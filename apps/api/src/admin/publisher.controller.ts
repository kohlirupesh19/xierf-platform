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
import { assertJournalAccess, CsrfGuard, PermissionsGuard, SessionAuthGuard, SuperAdminGuard } from '../auth/guards';
import { SupervisoryService } from '../supervisory/supervisory.service';
import { CurrentAdmin, RequirePermissions } from '../common/decorators';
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
    @CurrentAdmin() admin: { id: string; email: string },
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
  async list(@Query('journalId') journalId?: string) {
    const rows = await this.prisma.specialIssue.findMany({
      where: {
        deletedAt: null,
        ...(journalId ? { journalId } : {}),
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
    @CurrentAdmin() admin: { id: string; email: string; roles: string[]; assignedJournalIds?: string[] },
    @Req() req: Request,
  ) {
    this.supervisory.assertRoutineOrEmergency(
      admin as never,
      req.headers['x-emergency-intervention'] as string | undefined,
      'create a special issue',
    );
    const data = validateWithZod(createSpecialIssueSchema, body);
    assertJournalAccess(admin as never, data.journalId);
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
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const existing = await this.prisma.specialIssue.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Special issue not found');
    const data = validateWithZod(updateSpecialIssueSchema, body);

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
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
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
  async list(@Query('journalId') journalId?: string) {
    const rows = await this.prisma.callForPapers.findMany({
      where: {
        deletedAt: null,
        ...(journalId ? { journalId } : {}),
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
    @CurrentAdmin() admin: { id: string; email: string; roles: string[]; assignedJournalIds?: string[] },
    @Req() req: Request,
  ) {
    this.supervisory.assertRoutineOrEmergency(
      admin as never,
      req.headers['x-emergency-intervention'] as string | undefined,
      'create a call for papers',
    );
    const data = validateWithZod(createCallForPapersSchema, body);
    if (data.journalId) assertJournalAccess(admin as never, data.journalId);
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
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
    const existing = await this.prisma.callForPapers.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Call for papers not found');
    const data = validateWithZod(updateCallForPapersSchema, body);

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
    @CurrentAdmin() admin: { id: string; email: string },
    @Req() req: Request,
  ) {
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
