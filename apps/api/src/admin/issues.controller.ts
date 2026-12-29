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
  Query,
  Req,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IssueStatus, type Issue, type Prisma } from '@prisma/client';
import type { Request } from 'express';
import { PERMISSIONS, slugify } from '@ijfma/shared-types';
import {
  addArticleToIssueSchema,
  createIssueSchema,
  reorderIssueArticlesSchema,
  updateIssueSchema,
} from '@ijfma/validation';
import {
  CurrentAdmin,
  RequirePermissions,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { parseEnumFilter } from '../common/query';
import { buildPublicMediaUrl } from '../common/media-url';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { StorageService } from '../storage/storage.module';
import { RevalidationService } from '../revalidation/revalidation.module';
import {
  JOURNAL_SCOPES,
  type JournalScope,
  assertJournalScope,
  assertSameJournal,
  emergencyReasonFrom,
  journalScopeWhere,
} from '../common/journal-scope';
import { assertLinkablePublicMedia } from '../common/media-ownership';
import { SupervisoryService } from '../supervisory/supervisory.service';

export interface IssueValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  articleChecks: Array<{
    articleId: string;
    title: string;
    passed: boolean;
    issues: string[];
  }>;
}

const STORAGE_CHECK_BATCH = 10;

@Controller('admin/issues')
@RequirePermissions(PERMISSIONS.ISSUES_MANAGE)
export class IssuesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly revalidation: RevalidationService,
    private readonly config: ConfigService,
    private readonly supervisory: SupervisoryService,
  ) {}

  private getApiBaseUrl(): string {
    return this.config.get<string>('API_PUBLIC_URL') || `http://localhost:${this.config.get<string>('PORT') || 4000}`;
  }

  /** Loads an issue and confirms the actor holds the required role on the journal that owns it. */
  private async loadScopedIssue(
    id: string,
    actor: RequestAdminContext,
    scope: JournalScope = JOURNAL_SCOPES.VOLUMES_ISSUES,
  ): Promise<Issue> {
    const issue = await this.prisma.issue.findUnique({ where: { id } });
    if (!issue) throw new NotFoundException('Issue not found');
    assertJournalScope(actor, issue.journalId, scope);
    return issue;
  }

  /** As `loadScopedIssue`, plus the supervisory rules that apply to routine content edits. */
  private async loadEditableIssue(
    id: string,
    actor: RequestAdminContext,
    req: Request,
    actionLabel: string,
  ): Promise<Issue> {
    const issue = await this.loadScopedIssue(id, actor);
    this.supervisory.assertRoutineOrEmergency(actor, emergencyReasonFrom(req), actionLabel);
    await this.supervisory.assertNotRestricted(actor, issue.journalId, 'ISSUE');
    return issue;
  }

  private async reviewIssueChange(actor: RequestAdminContext, issue: Issue, summary: string): Promise<void> {
    await this.supervisory.reviewLiveChange(
      actor,
      { journalId: issue.journalId, type: 'ISSUE', id: issue.id, isLive: issue.status === 'PUBLISHED' },
      summary,
    );
  }

  private async assertRelatedRecords(
    journalId: string | null,
    related: { volumeId?: string; specialIssueId?: string | null },
  ): Promise<void> {
    if (related.volumeId) {
      const volume = await this.prisma.volume.findUnique({
        where: { id: related.volumeId },
        select: { journalId: true },
      });
      if (!volume) throw new NotFoundException('Selected volume not found');
      assertSameJournal(journalId, volume.journalId, 'volume');
    }
    if (related.specialIssueId) {
      const special = await this.prisma.specialIssue.findFirst({
        where: { id: related.specialIssueId, deletedAt: null },
        select: { journalId: true },
      });
      if (!special) throw new NotFoundException('Selected special issue not found');
      assertSameJournal(journalId, special.journalId, 'special issue');
    }
  }

  private async findArticlesPublishedElsewhere(issueId: string, articleIds: string[]): Promise<Set<string>> {
    const links = await this.prisma.issueArticle.findMany({
      where: { articleId: { in: articleIds }, issueId: { not: issueId }, issue: { status: 'PUBLISHED' } },
      select: { articleId: true },
    });
    return new Set(links.map((link) => link.articleId));
  }

  /** Storage keys that really exist, looked up a few at a time because each check is a network call. */
  private async findStoredFiles(files: Array<{ storageKey: string; storageProvider: string }>): Promise<Set<string>> {
    const found = new Set<string>();
    for (let start = 0; start < files.length; start += STORAGE_CHECK_BATCH) {
      const batch = files.slice(start, start + STORAGE_CHECK_BATCH);
      const exists = await Promise.all(
        batch.map((file) => this.storage.exists(file.storageKey, file.storageProvider as 'local' | 's3')),
      );
      batch.filter((_, index) => exists[index]).forEach((file) => found.add(file.storageKey));
    }
    return found;
  }

  private async runIssueValidation(issueId: string): Promise<IssueValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    const articleChecks: IssueValidationResult['articleChecks'] = [];

    const issue = await this.prisma.issue.findUnique({
      where: { id: issueId },
      include: {
        volume: true,
        issueArticles: {
          orderBy: { displayOrder: 'asc' },
          include: {
            article: {
              include: {
                articleAuthors: { include: { author: true }, orderBy: { authorOrder: 'asc' } },
                articleFiles: { where: { isCurrent: true }, include: { mediaFile: true } },
              },
            },
          },
        },
      },
    });

    if (!issue) {
      return { valid: false, errors: ['Issue not found.'], warnings, articleChecks };
    }

    if (!issue.volume) errors.push('Issue must be linked to a valid volume.');
    if (!issue.title || issue.title.trim().length < 2) errors.push('Issue title is required.');
    if (!issue.publicationDate) errors.push('Publication date must be set before publishing.');
    if (issue.issueArticles.length === 0) {
      errors.push('At least one article must be attached to the issue before publishing.');
    }

    const [publishedElsewhere, storedKeys] = await Promise.all([
      this.findArticlesPublishedElsewhere(issue.id, issue.issueArticles.map((ia) => ia.articleId)),
      this.findStoredFiles(issue.issueArticles.flatMap((ia) => ia.article.articleFiles.map((f) => f.mediaFile))),
    ]);
    const seenArticleIds = new Set<string>();
    const seenSlugs = new Set<string>();
    const seenDois = new Set<string>();

    for (const ia of issue.issueArticles) {
      const a = ia.article;
      const aIssues: string[] = [];

      if (seenArticleIds.has(a.id)) aIssues.push('Duplicate article entry in this issue.');
      seenArticleIds.add(a.id);

      if (seenSlugs.has(a.slug)) aIssues.push('Duplicate article slug detected.');
      seenSlugs.add(a.slug);

      if (a.doi) {
        if (seenDois.has(a.doi.toLowerCase())) aIssues.push(`Duplicate DOI detected: ${a.doi}`);
        seenDois.add(a.doi.toLowerCase());
      }

      if (!a.title || a.title.trim().length < 5) aIssues.push('Article title is missing or too short.');
      if (a.articleAuthors.length === 0) aIssues.push('At least one author is required.');
      if (!a.abstract || a.abstract.trim().length < 20) aIssues.push('Abstract is missing or shorter than 20 characters.');

      // Check conflict in other active published issues
      if (publishedElsewhere.has(a.id)) {
        aIssues.push('This article is already published in another active issue.');
      }

      const mainPdf = a.articleFiles.find((f) => f.role === 'MAIN_PDF' && f.isCurrent);
      if (!mainPdf) {
        aIssues.push('Main article PDF file is missing.');
      } else {
        if (mainPdf.mediaFile.visibility !== 'PUBLIC') {
          aIssues.push('Main article PDF must have public visibility to be published.');
        }
        if (!storedKeys.has(mainPdf.mediaFile.storageKey)) {
          aIssues.push('Main article PDF is missing or inaccessible in storage.');
        }
      }

      if (!a.aiDisclosure && !a.conflictOfInterest) {
        warnings.push(`"${a.title}" is missing conflict-of-interest and AI disclosure declarations.`);
      }
      if (!a.keywords || a.keywords.length === 0) {
        warnings.push(`"${a.title}" has no keywords assigned.`);
      }

      articleChecks.push({
        articleId: a.id,
        title: a.title,
        passed: aIssues.length === 0,
        issues: aIssues,
      });

      if (aIssues.length > 0) {
        errors.push(`Article "${a.title}": ${aIssues.join(' ')}`);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      articleChecks,
    };
  }

  @Get()
  async list(
    @CurrentAdmin() actor: RequestAdminContext,
    @Query('volumeId') volumeId?: string,
    @Query('status') status?: string,
    @Query('journalId') journalId?: string,
  ) {
    const base = this.getApiBaseUrl();
    const where: Prisma.IssueWhereInput = journalScopeWhere(actor, JOURNAL_SCOPES.VOLUMES_ISSUES, journalId);
    if (volumeId) where.volumeId = volumeId;
    where.status = parseEnumFilter(IssueStatus, status, 'issue status');

    const issues = await this.prisma.issue.findMany({
      where,
      orderBy: [{ publicationYear: 'desc' }, { volume: { volumeNumber: 'desc' } }, { issueNumber: 'desc' }],
      include: {
        volume: true,
        journal: { select: { id: true, name: true, acronym: true, slug: true } },
        specialIssue: { select: { id: true, title: true } },
        _count: { select: { issueArticles: true } },
      },
    });
    const reviewMap = await this.supervisory.getLatestReviewMap(
      'ISSUE',
      issues.map((i) => i.id),
    );
    return {
      data: issues.map((i) => ({
        id: i.id,
        journalId: i.journalId,
        journal: i.journal,
        specialIssueId: i.specialIssueId,
        specialIssue: i.specialIssue,
        volumeId: i.volumeId,
        volumeNumber: i.volume.volumeNumber,
        volumeTitle: i.volume.title,
        issueNumber: i.issueNumber,
        slug: i.slug,
        title: i.title,
        publicationYear: i.publicationYear,
        publicationDate: i.publicationDate?.toISOString() ?? null,
        description: i.description,
        coverImageUrl: buildPublicMediaUrl(base, i.coverImageId),
        issueDoi: i.issueDoi,
        isSpecialIssue: i.isSpecialIssue,
        status: i.status,
        publishedAt: i.publishedAt?.toISOString() ?? null,
        unpublishedAt: i.unpublishedAt?.toISOString() ?? null,
        archivedAt: i.archivedAt?.toISOString() ?? null,
        articleCount: i._count.issueArticles,
        updatedAt: i.updatedAt.toISOString(),
        supervisoryReview: reviewMap.get(i.id) ?? null,
      })),
    };
  }

  @Get(':id')
  async getOne(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() actor: RequestAdminContext) {
    await this.loadScopedIssue(id, actor);
    const base = this.getApiBaseUrl();
    const issue = await this.prisma.issue.findUnique({
      where: { id },
      include: {
        volume: true,
        issueArticles: {
          orderBy: { displayOrder: 'asc' },
          include: {
            article: {
              include: {
                articleAuthors: { include: { author: true }, orderBy: { authorOrder: 'asc' } },
                articleFiles: { where: { isCurrent: true }, include: { mediaFile: true } },
              },
            },
          },
        },
      },
    });
    if (!issue) throw new NotFoundException('Issue not found');

    return {
      id: issue.id,
      journalId: issue.journalId,
      volumeId: issue.volumeId,
      volumeNumber: issue.volume.volumeNumber,
      volumeTitle: issue.volume.title,
      issueNumber: issue.issueNumber,
      slug: issue.slug,
      title: issue.title,
      publicationYear: issue.publicationYear,
      publicationDate: issue.publicationDate?.toISOString() ?? null,
      description: issue.description,
      editorialNote: issue.editorialNote,
      coverImageId: issue.coverImageId,
      coverImageUrl: buildPublicMediaUrl(base, issue.coverImageId),
      issueDoi: issue.issueDoi,
      isSpecialIssue: issue.isSpecialIssue,
      status: issue.status,
      publishedAt: issue.publishedAt?.toISOString() ?? null,
      unpublishedAt: issue.unpublishedAt?.toISOString() ?? null,
      archivedAt: issue.archivedAt?.toISOString() ?? null,
      articles: issue.issueArticles.map((ia) => {
        const mainPdf = ia.article.articleFiles.find((f) => f.role === 'MAIN_PDF' && f.isCurrent);
        return {
          id: ia.article.id,
          title: ia.article.title,
          slug: ia.article.slug,
          articleType: ia.article.articleType,
          status: ia.article.status,
          editorialStatus: ia.article.editorialStatus,
          pageRange: ia.article.pageRange,
          doi: ia.article.doi,
          displayOrder: ia.displayOrder,
          authors: ia.article.articleAuthors.map((aa) => ({
            fullName: aa.author.fullName,
            isCorresponding: aa.isCorresponding,
          })),
          hasPdf: Boolean(mainPdf),
          pdfUrl: mainPdf ? buildPublicMediaUrl(base, mainPdf.mediaFileId) : null,
        };
      }),
    };
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(createIssueSchema))
    body: {
      journalId?: string | null;
      volumeId: string;
      specialIssueId?: string | null;
      issueNumber: number;
      title: string;
      slug?: string;
      publicationYear: number;
      publicationDate?: string | null;
      description?: string | null;
      editorialNote?: string | null;
      coverImageId?: string | null;
      issueDoi?: string | null;
      isSpecialIssue: boolean;
      status: 'DRAFT' | 'SCHEDULED' | 'ARCHIVED';
    },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    this.supervisory.assertRoutineOrEmergency(
      actor,
      emergencyReasonFrom(req),
      'create an issue',
    );
    const volume = await this.prisma.volume.findUnique({ where: { id: body.volumeId } });
    if (!volume) throw new NotFoundException('Selected volume not found');
    const resolvedJournalId = volume.journalId;
    if (!resolvedJournalId) {
      throw new BadRequestException('Assign the selected volume to a journal before adding issues to it.');
    }
    assertJournalScope(actor, resolvedJournalId, JOURNAL_SCOPES.VOLUMES_ISSUES);
    if (body.journalId) assertSameJournal(body.journalId, resolvedJournalId, 'volume');
    await this.supervisory.assertNotRestricted(actor, resolvedJournalId, 'ISSUE');
    await this.assertRelatedRecords(resolvedJournalId, { specialIssueId: body.specialIssueId });
    await assertLinkablePublicMedia(this.prisma, body.coverImageId, {
      journalIds: [resolvedJournalId],
      kind: 'image',
    });

    const dup = await this.prisma.issue.findUnique({
      where: {
        volumeId_issueNumber: { volumeId: body.volumeId, issueNumber: body.issueNumber },
      },
    });
    if (dup) {
      throw new ConflictException(
        `Issue ${body.issueNumber} already exists in Volume ${volume.volumeNumber}.`,
      );
    }

    const baseSlug =
      body.slug || slugify(`vol-${volume.volumeNumber}-issue-${body.issueNumber}-${body.publicationYear}`);
    const existingSlug = await this.prisma.issue.findUnique({ where: { slug: baseSlug } });
    const slug = existingSlug ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;

    const created = await this.prisma.issue.create({
      data: {
        journalId: resolvedJournalId,
        volumeId: body.volumeId,
        specialIssueId: body.specialIssueId ?? null,
        issueNumber: body.issueNumber,
        slug,
        title: body.title,
        publicationYear: body.publicationYear,
        publicationDate: body.publicationDate ? new Date(body.publicationDate) : null,
        description: body.description ?? null,
        editorialNote: body.editorialNote ?? null,
        coverImageId: body.coverImageId ?? null,
        issueDoi: body.issueDoi ?? null,
        isSpecialIssue: body.isSpecialIssue || Boolean(body.specialIssueId),
        status: body.status,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'issue.created',
      resourceType: 'issue',
      resourceId: created.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { volumeNumber: volume.volumeNumber, issueNumber: created.issueNumber, title: created.title },
    });

    return created;
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateIssueSchema))
    body: Record<string, unknown>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.loadEditableIssue(id, actor, req, 'modify an issue');
    if (body.journalId !== undefined) {
      assertSameJournal(existing.journalId, body.journalId as string | null, 'journal');
    }
    await this.assertRelatedRecords(existing.journalId, {
      volumeId: body.volumeId as string | undefined,
      specialIssueId: body.specialIssueId as string | null | undefined,
    });
    if (body.coverImageId !== undefined && body.coverImageId !== existing.coverImageId) {
      await assertLinkablePublicMedia(this.prisma, body.coverImageId as string | null, {
        journalIds: existing.journalId ? [existing.journalId] : null,
        kind: 'image',
      });
    }
    if (existing.status === 'PUBLISHED' && body.status !== undefined) {
      throw new ConflictException('Unpublish or archive this issue to change its status.');
    }

    const updated = await this.prisma.issue.update({
      where: { id },
      data: {
        ...(body.volumeId !== undefined ? { volumeId: body.volumeId as string } : {}),
        ...(body.specialIssueId !== undefined ? { specialIssueId: body.specialIssueId as string | null } : {}),
        ...(body.issueNumber !== undefined ? { issueNumber: body.issueNumber as number } : {}),
        ...(body.title !== undefined ? { title: body.title as string } : {}),
        ...(body.slug !== undefined ? { slug: body.slug as string } : {}),
        ...(body.publicationYear !== undefined ? { publicationYear: body.publicationYear as number } : {}),
        ...(body.publicationDate !== undefined
          ? { publicationDate: body.publicationDate ? new Date(body.publicationDate as string) : null }
          : {}),
        ...(body.description !== undefined ? { description: body.description as string | null } : {}),
        ...(body.editorialNote !== undefined ? { editorialNote: body.editorialNote as string | null } : {}),
        ...(body.coverImageId !== undefined ? { coverImageId: body.coverImageId as string | null } : {}),
        ...(body.issueDoi !== undefined ? { issueDoi: body.issueDoi as string | null } : {}),
        ...(body.isSpecialIssue !== undefined ? { isSpecialIssue: body.isSpecialIssue as boolean } : {}),
        ...(body.status !== undefined
          ? { status: body.status as 'DRAFT' | 'SCHEDULED' | 'ARCHIVED' }
          : {}),
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'issue.updated',
      resourceType: 'issue',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { fields: Object.keys(body) },
    });
    await this.reviewIssueChange(actor, updated, 'Edited while published.');

    if (existing.status === 'PUBLISHED') {
      await this.revalidation.revalidatePaths(['/', '/current-issue', '/archives', `/issue/${updated.slug}`], ['issues'], 'issue.updated');
    }

    return updated;
  }

  @Post(':id/duplicate')
  async duplicate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    await this.loadEditableIssue(id, actor, req, 'duplicate an issue');
    const source = await this.prisma.issue.findUnique({ where: { id }, include: { volume: true } });
    if (!source) throw new NotFoundException('Issue not found');

    const maxIssue = await this.prisma.issue.aggregate({
      where: { volumeId: source.volumeId },
      _max: { issueNumber: true },
    });
    const nextNumber = (maxIssue._max.issueNumber ?? 0) + 1;
    const slug = `${slugify(`vol-${source.volume.volumeNumber}-issue-${nextNumber}-${source.publicationYear}`)}-${Date.now().toString(36)}`;

    const created = await this.prisma.issue.create({
      data: {
        journalId: source.journalId,
        volumeId: source.volumeId,
        issueNumber: nextNumber,
        slug,
        title: `${source.title} (Copy)`,
        publicationYear: source.publicationYear,
        description: source.description,
        editorialNote: source.editorialNote,
        isSpecialIssue: source.isSpecialIssue,
        status: 'DRAFT',
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'issue.duplicated',
      resourceType: 'issue',
      resourceId: created.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { sourceIssueId: id },
    });

    return created;
  }

  @Post(':id/articles')
  async addArticle(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(addArticleToIssueSchema))
    body: { articleId: string; displayOrder?: number },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const [issue, article] = await Promise.all([
      this.loadEditableIssue(id, actor, req, 'change the articles in an issue'),
      this.prisma.article.findFirst({ where: { id: body.articleId, deletedAt: null } }),
    ]);
    if (!article) throw new NotFoundException('Article not found');
    assertSameJournal(issue.journalId, article.journalId, 'article');

    const otherActive = await this.prisma.issueArticle.findFirst({
      where: {
        articleId: article.id,
        issueId: { not: issue.id },
        issue: { status: { in: ['PUBLISHED', 'SCHEDULED', 'DRAFT'] } },
      },
      include: { issue: { select: { title: true, issueNumber: true } } },
    });
    if (otherActive) {
      throw new ConflictException(
        `This article is already assigned to "${otherActive.issue.title}" (Issue ${otherActive.issue.issueNumber}). Remove it there first.`,
      );
    }

    const maxOrder = await this.prisma.issueArticle.aggregate({
      where: { issueId: id },
      _max: { displayOrder: true },
    });
    const order = body.displayOrder ?? (maxOrder._max.displayOrder ?? -1) + 1;

    await this.prisma.$transaction([
      this.prisma.issueArticle.upsert({
        where: { issueId_articleId: { issueId: id, articleId: article.id } },
        update: { displayOrder: order },
        create: { issueId: id, articleId: article.id, displayOrder: order },
      }),
      this.prisma.article.update({
        where: { id: article.id },
        data: {
          volumeId: issue.volumeId,
          issueId: issue.id,
          publicationYear: issue.publicationYear,
        },
      }),
    ]);

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'issue.article_added',
      resourceType: 'issue',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { articleId: article.id, title: article.title },
    });
    await this.reviewIssueChange(actor, issue, `Added article "${article.title}" while published.`);

    return { added: true };
  }

  @Delete(':id/articles/:articleId')
  async removeArticle(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('articleId', ParseUUIDPipe) articleId: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const issue = await this.loadEditableIssue(id, actor, req, 'change the articles in an issue');
    await this.prisma.$transaction([
      this.prisma.issueArticle.deleteMany({ where: { issueId: id, articleId } }),
      this.prisma.article.updateMany({
        where: { id: articleId, issueId: id },
        data: { issueId: null },
      }),
    ]);

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'issue.article_removed',
      resourceType: 'issue',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { articleId },
    });
    await this.reviewIssueChange(actor, issue, 'Removed an article while published.');

    return { removed: true };
  }

  @Patch(':id/articles/reorder')
  async reorderArticles(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reorderIssueArticlesSchema))
    body: { articleIds: string[] },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const issue = await this.loadEditableIssue(id, actor, req, 'reorder the articles in an issue');
    await this.prisma.$transaction(
      body.articleIds.map((articleId, idx) =>
        this.prisma.issueArticle.updateMany({
          where: { issueId: id, articleId },
          data: { displayOrder: idx },
        }),
      ),
    );

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'issue.articles_reordered',
      resourceType: 'issue',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { count: body.articleIds.length },
    });
    await this.reviewIssueChange(actor, issue, 'Reordered articles while published.');

    return { reordered: true };
  }

  @Get(':id/validate')
  async validate(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() actor: RequestAdminContext) {
    await this.loadScopedIssue(id, actor);
    return this.runIssueValidation(id);
  }

  @Get(':id/preview')
  async preview(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() actor: RequestAdminContext) {
    const issue = await this.getOne(id, actor);
    const validation = await this.runIssueValidation(id);
    return { issue, validation };
  }

  @Post(':id/publish')
  @RequirePermissions(PERMISSIONS.ISSUES_PUBLISH)
  async publish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const preIssue = await this.loadScopedIssue(id, actor, JOURNAL_SCOPES.PUBLISH);
    await this.supervisory.assertApprovedForPublish(
      actor,
      preIssue.journalId,
      'ISSUE',
      id,
      emergencyReasonFrom(req),
    );
    // Publishing activates a draft volume, so the volume has to clear its own approval gate too.
    const volume = await this.prisma.volume.findUniqueOrThrow({
      where: { id: preIssue.volumeId },
      select: { status: true, journalId: true },
    });
    if (volume.status === 'DRAFT') {
      await this.supervisory.assertApprovedForPublish(
        actor,
        volume.journalId,
        'VOLUME',
        preIssue.volumeId,
        emergencyReasonFrom(req),
      );
    }
    const validation = await this.runIssueValidation(id);
    if (!validation.valid) {
      throw new BadRequestException({
        message: 'Issue failed pre-publication validation checks.',
        errors: validation.errors,
      });
    }

    const now = new Date();
    const published = await this.prisma.$transaction(async (tx) => {
      const issue = await tx.issue.findUniqueOrThrow({
        where: { id },
        include: {
          issueArticles: { include: { article: { select: { journalId: true, deletedAt: true, status: true } } } },
          volume: true,
        },
      });
      assertSameJournal(issue.journalId, issue.volume.journalId, 'volume');
      for (const { article } of issue.issueArticles) {
        assertSameJournal(issue.journalId, article.journalId, 'article');
        if (article.deletedAt || article.status === 'RETRACTED') {
          throw new ConflictException('Remove deleted or retracted articles from this issue before publishing it.');
        }
      }

      const pubDate = issue.publicationDate ?? now;
      const articleIds = issue.issueArticles.map((ia) => ia.articleId);

      await tx.volume.update({
        where: { id: issue.volumeId },
        data: { status: issue.volume.status === 'DRAFT' ? 'ACTIVE' : issue.volume.status },
      });

      const updatedIssue = await tx.issue.update({
        where: { id },
        data: {
          status: 'PUBLISHED',
          publicationDate: pubDate,
          publishedAt: now,
          unpublishedAt: null,
        },
      });

      await tx.article.updateMany({
        where: { id: { in: articleIds } },
        data: {
          status: 'PUBLISHED',
          editorialStatus: 'COMPLETED',
          volumeId: issue.volumeId,
          issueId: issue.id,
          publicationYear: issue.publicationYear,
          publicationDate: pubDate,
          publishedAt: now,
          unpublishedAt: null,
        },
      });

      const publishedArticles = await tx.article.findMany({
        where: { id: { in: articleIds } },
        select: { slug: true },
      });

      return { updatedIssue, articleSlugs: publishedArticles.map((a) => a.slug) };
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'issue.published',
      resourceType: 'issue',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: {
        slug: published.updatedIssue.slug,
        articleCount: published.articleSlugs.length,
      },
    });
    await this.reviewIssueChange(actor, published.updatedIssue, 'Published without prior approval.');

    await this.revalidation.revalidatePaths([
      '/',
      '/current-issue',
      '/archives',
      '/articles',
      '/search',
      '/sitemap.xml',
      '/rss.xml',
      `/issue/${published.updatedIssue.slug}`,
      ...published.articleSlugs.map((s) => `/article/${s}`),
    ], ['issues', 'articles'], 'issue.published');

    return {
      published: true,
      issue: published.updatedIssue,
      warnings: validation.warnings,
    };
  }

  @Post(':id/unpublish')
  @RequirePermissions(PERMISSIONS.ISSUES_PUBLISH)
  async unpublish(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { confirmed?: boolean },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    if (!body?.confirmed) {
      throw new BadRequestException('Explicit confirmation is required to unpublish an issue.');
    }
    await this.loadScopedIssue(id, actor, JOURNAL_SCOPES.PUBLISH);

    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const issue = await tx.issue.findUniqueOrThrow({
        where: { id },
        include: { issueArticles: true },
      });
      const articleIds = issue.issueArticles.map((ia) => ia.articleId);

      const updatedIssue = await tx.issue.update({
        where: { id },
        data: { status: 'DRAFT', unpublishedAt: now },
      });

      await tx.article.updateMany({
        where: { id: { in: articleIds }, status: 'PUBLISHED' },
        data: { status: 'UNPUBLISHED', unpublishedAt: now },
      });

      const articles = await tx.article.findMany({
        where: { id: { in: articleIds } },
        select: { slug: true },
      });

      return { updatedIssue, articleSlugs: articles.map((a) => a.slug) };
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'issue.unpublished',
      resourceType: 'issue',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: {
        slug: result.updatedIssue.slug,
        preservedArticleCount: result.articleSlugs.length,
      },
    });

    await this.revalidation.revalidatePaths([
      '/',
      '/current-issue',
      '/archives',
      '/articles',
      '/search',
      '/sitemap.xml',
      '/rss.xml',
      `/issue/${result.updatedIssue.slug}`,
      ...result.articleSlugs.map((s) => `/article/${s}`),
    ], ['issues', 'articles'], 'issue.unpublished');

    return { unpublished: true, issue: result.updatedIssue };
  }

  @Post(':id/archive')
  @RequirePermissions(PERMISSIONS.ISSUES_PUBLISH)
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    await this.loadScopedIssue(id, actor, JOURNAL_SCOPES.PUBLISH);
    const updated = await this.prisma.issue.update({
      where: { id },
      data: { status: 'ARCHIVED', archivedAt: new Date() },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'issue.archived',
      resourceType: 'issue',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
    return updated;
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.ISSUES_PUBLISH)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.issue.findUnique({
      where: { id },
      include: {
        volume: { select: { volumeNumber: true } },
        _count: { select: { issueArticles: true, primaryArticles: true } },
      },
    });
    if (!existing) throw new NotFoundException('Issue not found');
    assertJournalScope(actor, existing.journalId, JOURNAL_SCOPES.PUBLISH);
    await this.supervisory.assertNotRestricted(actor, existing.journalId, 'ISSUE');

    if (existing.status === 'PUBLISHED') {
      throw new ConflictException(
        'Published issues cannot be deleted directly. Unpublish the issue first to preserve publication history.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      // Preserve all article records by detaching them instead of cascading deletion
      await tx.article.updateMany({
        where: { issueId: id },
        data: { issueId: null },
      });
      await tx.issueArticle.deleteMany({ where: { issueId: id } });
      await tx.issue.delete({ where: { id } });
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'issue.deleted',
      resourceType: 'issue',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: {
        volumeNumber: existing.volume.volumeNumber,
        issueNumber: existing.issueNumber,
        title: existing.title,
        previousStatus: existing.status,
        detachedArticles: existing._count.issueArticles,
      },
    });

    await this.revalidation.revalidatePaths(['/', '/current-issue', '/archives']);

    return {
      deleted: true,
      detachedArticles: existing._count.issueArticles,
    };
  }
}
