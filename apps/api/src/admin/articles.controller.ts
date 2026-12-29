import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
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
import { ArticleStatus, type Article, type Prisma } from '@prisma/client';
import type { Request } from 'express';
import { PERMISSIONS, slugify } from '@ijfma/shared-types';
import { createArticleSchema, updateArticleSchema } from '@ijfma/validation';
import {
  CurrentAdmin,
  RequirePermissions,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { articlesByAuthor } from '../common/article-search';
import { parseEnumFilter, parsePage } from '../common/query';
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
  resolveOwnedJournalId,
} from '../common/journal-scope';
import { assertLinkablePublicMedia } from '../common/media-ownership';
import { SupervisoryService } from '../supervisory/supervisory.service';

@Controller('admin/articles')
@RequirePermissions(PERMISSIONS.ARTICLES_MANAGE)
export class ArticlesController {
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

  /** Loads a non-deleted article and confirms the actor's role on the journal that owns it. */
  private async loadScopedArticle(
    id: string,
    actor: RequestAdminContext,
    scope: JournalScope = JOURNAL_SCOPES.ARTICLES,
  ): Promise<Article> {
    const article = await this.prisma.article.findFirst({ where: { id, deletedAt: null } });
    if (!article) throw new NotFoundException('Article not found');
    assertJournalScope(actor, article.journalId, scope);
    return article;
  }

  private async assertPlacement(
    journalId: string | null,
    placement: { volumeId?: string | null; issueId?: string | null },
  ): Promise<void> {
    const { volumeId, issueId } = placement;
    if (volumeId) {
      const volume = await this.prisma.volume.findUnique({ where: { id: volumeId }, select: { journalId: true } });
      if (!volume) throw new NotFoundException('Selected volume not found');
      assertSameJournal(journalId, volume.journalId, 'volume');
    }
    if (issueId) {
      const issue = await this.prisma.issue.findUnique({
        where: { id: issueId },
        select: { journalId: true, volumeId: true },
      });
      if (!issue) throw new NotFoundException('Selected issue not found');
      assertSameJournal(journalId, issue.journalId, 'issue');
      if (volumeId && issue.volumeId !== volumeId) {
        throw new BadRequestException('The selected issue is not part of the selected volume.');
      }
    }
  }

  /** Uses the chosen volume or issue to work out the journal when the client did not send one. */
  private async inferJournalId(placement: { volumeId?: string | null; issueId?: string | null }): Promise<string | null> {
    const source = placement.issueId
      ? await this.prisma.issue.findUnique({ where: { id: placement.issueId }, select: { journalId: true } })
      : placement.volumeId
        ? await this.prisma.volume.findUnique({ where: { id: placement.volumeId }, select: { journalId: true } })
        : null;
    return source?.journalId ?? null;
  }

  @Get()
  async list(
    @CurrentAdmin() actor: RequestAdminContext,
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('journalId') journalId?: string,
    @Query('unassigned') unassigned?: string,
    @Query('page') pageStr?: string,
    @Query('limit') limitStr?: string,
  ) {
    const base = this.getApiBaseUrl();
    const { page, limit, skip } = parsePage(pageStr, limitStr, { defaultLimit: 25, maxLimit: 100 });
    const where: Prisma.ArticleWhereInput = {
      deletedAt: null,
      ...journalScopeWhere(actor, JOURNAL_SCOPES.ARTICLES, journalId),
    };
    where.status = parseEnumFilter(ArticleStatus, status, 'article status');
    if (unassigned === 'true') where.issueArticles = { none: {} };
    if (q && q.trim()) {
      where.OR = [
        { title: { contains: q.trim(), mode: 'insensitive' } },
        { doi: { contains: q.trim(), mode: 'insensitive' } },
        await articlesByAuthor(this.prisma, q.trim()),
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.article.count({ where }),
      this.prisma.article.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip,
        take: limit,
        include: {
          journal: { select: { id: true, name: true, acronym: true, slug: true } },
          volume: { select: { volumeNumber: true } },
          primaryIssue: { select: { id: true, title: true, issueNumber: true, status: true } },
          articleAuthors: {
            orderBy: { authorOrder: 'asc' },
            include: { author: { select: { fullName: true } } },
          },
          articleFiles: { where: { isCurrent: true, role: 'MAIN_PDF' } },
        },
      }),
    ]);

    const reviewMap = await this.supervisory.getLatestReviewMap(
      'ARTICLE',
      items.map((a) => a.id),
    );
    return {
      data: items.map((a) => ({
        id: a.id,
        journalId: a.journalId,
        journal: a.journal,
        title: a.title,
        slug: a.slug,
        articleType: a.articleType,
        status: a.status,
        editorialStatus: a.editorialStatus,
        doi: a.doi,
        pageRange: a.pageRange,
        publicationYear: a.publicationYear,
        publicationDate: a.publicationDate?.toISOString() ?? null,
        volumeNumber: a.volume?.volumeNumber ?? null,
        issue: a.primaryIssue,
        authors: a.articleAuthors.map((aa) => aa.author.fullName),
        hasPdf: a.articleFiles.length > 0,
        pdfUrl: a.articleFiles[0] ? buildPublicMediaUrl(base, a.articleFiles[0].mediaFileId) : null,
        updatedAt: a.updatedAt.toISOString(),
        supervisoryReview: reviewMap.get(a.id) ?? null,
      })),
      meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  @Get(':id')
  async getOne(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() actor: RequestAdminContext) {
    await this.loadScopedArticle(id, actor);
    const base = this.getApiBaseUrl();
    const article = await this.prisma.article.findUnique({
      where: { id },
      include: {
        volume: true,
        primaryIssue: true,
        articleAuthors: { include: { author: true }, orderBy: { authorOrder: 'asc' } },
        articleFiles: {
          orderBy: [{ role: 'asc' }, { version: 'desc' }],
          include: { mediaFile: true },
        },
        references: { orderBy: { order: 'asc' } },
        metadataHistory: {
          orderBy: { createdAt: 'desc' },
          take: 25,
          include: { changedBy: { select: { email: true, fullName: true } } },
        },
      },
    });
    if (!article) throw new NotFoundException('Article not found');

    const mainPdf = article.articleFiles.find((f) => f.role === 'MAIN_PDF' && f.isCurrent);
    const thumb = article.articleFiles.find((f) => f.role === 'THUMBNAIL' && f.isCurrent);

    return {
      ...article,
      publicationDate: article.publicationDate?.toISOString() ?? null,
      receivedDate: article.receivedDate?.toISOString() ?? null,
      revisedDate: article.revisedDate?.toISOString() ?? null,
      acceptedDate: article.acceptedDate?.toISOString() ?? null,
      publishedAt: article.publishedAt?.toISOString() ?? null,
      unpublishedAt: article.unpublishedAt?.toISOString() ?? null,
      retractedAt: article.retractedAt?.toISOString() ?? null,
      createdAt: article.createdAt.toISOString(),
      updatedAt: article.updatedAt.toISOString(),
      mainPdfId: mainPdf?.mediaFileId ?? null,
      mainPdfUrl: mainPdf ? buildPublicMediaUrl(base, mainPdf.mediaFileId) : null,
      mainPdfName: mainPdf?.mediaFile.originalName ?? null,
      thumbnailImageId: thumb?.mediaFileId ?? null,
      thumbnailUrl: thumb ? buildPublicMediaUrl(base, thumb.mediaFileId) : null,
      authors: article.articleAuthors.map((aa) => ({
        id: aa.author.id,
        fullName: aa.author.fullName,
        affiliation: aa.affiliationSnap ?? aa.author.affiliation,
        country: aa.countrySnap ?? aa.author.country,
        email: aa.author.email,
        orcid: aa.author.orcid,
        isCorresponding: aa.isCorresponding,
        authorOrder: aa.authorOrder,
      })),
    };
  }

  @Post()
  async create(
    @Body(new ZodValidationPipe(createArticleSchema))
    body: {
      title: string;
      slug?: string;
      articleType:
        | 'ORIGINAL_RESEARCH'
        | 'REVIEW_ARTICLE'
        | 'SYSTEMATIC_LITERATURE_REVIEW'
        | 'SURVEY_ARTICLE'
        | 'SHORT_COMMUNICATION'
        | 'TECHNICAL_NOTE'
        | 'PERSPECTIVE_ARTICLE';
      abstract: string;
      keywords: string[];
      subjectCategory?: string | null;
      editorialStatus: 'DRAFT' | 'UNDER_PREPARATION' | 'READY_FOR_PUBLICATION' | 'ACCEPTED' | 'TYPESETTING' | 'COMPLETED';
      journalId?: string | null;
      volumeId?: string | null;
      issueId?: string | null;
      publicationYear?: number | null;
      publicationDate?: string | null;
      receivedDate?: string | null;
      revisedDate?: string | null;
      acceptedDate?: string | null;
      pageRange?: string | null;
      articleNumber?: string | null;
      doi?: string | null;
      license?: string | null;
      copyrightStatement?: string | null;
      fundingStatement?: string | null;
      conflictOfInterest?: string | null;
      acknowledgements?: string | null;
      authorContributions?: string | null;
      dataAvailability?: string | null;
      ethicsStatement?: string | null;
      aiDisclosure?: string | null;
      mainPdfId?: string | null;
      thumbnailImageId?: string | null;
      authors: Array<{
        fullName: string;
        affiliation?: string | null;
        country?: string | null;
        email?: string | null;
        orcid?: string | null;
        isCorresponding: boolean;
        authorOrder: number;
      }>;
      references: Array<{ order: number; citationText: string; doi?: string | null; url?: string | null }>;
    },
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    if (body.doi) {
      const dupDoi = await this.prisma.article.findUnique({ where: { doi: body.doi } });
      if (dupDoi) throw new ConflictException(`DOI ${body.doi} is already assigned to another article.`);
    }

    const baseSlug = body.slug || slugify(body.title);
    const dupSlug = await this.prisma.article.findUnique({ where: { slug: baseSlug } });
    const slug = dupSlug ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;

    this.supervisory.assertRoutineOrEmergency(actor, emergencyReasonFrom(req), 'create an article record');
    const resolvedJournalId = resolveOwnedJournalId(
      actor,
      JOURNAL_SCOPES.ARTICLES,
      body.journalId ?? (await this.inferJournalId(body)),
    );
    await this.supervisory.assertNotRestricted(actor, resolvedJournalId, 'ARTICLE');
    await this.assertPlacement(resolvedJournalId, body);
    const mediaOwner = { journalIds: [resolvedJournalId] };
    await assertLinkablePublicMedia(this.prisma, body.mainPdfId, { ...mediaOwner, kind: 'pdf' });
    await assertLinkablePublicMedia(this.prisma, body.thumbnailImageId, { ...mediaOwner, kind: 'image' });

    const created = await this.prisma.$transaction(async (tx) => {
      const article = await tx.article.create({
        data: {
          journalId: resolvedJournalId,
          title: body.title,
          slug,
          articleType: body.articleType,
          abstract: body.abstract,
          keywords: body.keywords,
          subjectCategory: body.subjectCategory ?? null,
          editorialStatus: body.editorialStatus,
          status: 'DRAFT',
          volumeId: body.volumeId ?? null,
          issueId: body.issueId ?? null,
          publicationYear: body.publicationYear ?? null,
          publicationDate: body.publicationDate ? new Date(body.publicationDate) : null,
          receivedDate: body.receivedDate ? new Date(body.receivedDate) : null,
          revisedDate: body.revisedDate ? new Date(body.revisedDate) : null,
          acceptedDate: body.acceptedDate ? new Date(body.acceptedDate) : null,
          pageRange: body.pageRange ?? null,
          articleNumber: body.articleNumber ?? null,
          doi: body.doi ?? null,
          license: body.license ?? null,
          copyrightStatement: body.copyrightStatement ?? null,
          fundingStatement: body.fundingStatement ?? null,
          conflictOfInterest: body.conflictOfInterest ?? null,
          acknowledgements: body.acknowledgements ?? null,
          authorContributions: body.authorContributions ?? null,
          dataAvailability: body.dataAvailability ?? null,
          ethicsStatement: body.ethicsStatement ?? null,
          aiDisclosure: body.aiDisclosure ?? null,
        },
      });

      if (body.issueId) {
        const maxOrder = await tx.issueArticle.aggregate({
          where: { issueId: body.issueId },
          _max: { displayOrder: true },
        });
        await tx.issueArticle.create({
          data: {
            issueId: body.issueId,
            articleId: article.id,
            displayOrder: (maxOrder._max.displayOrder ?? -1) + 1,
          },
        });
      }

      for (let idx = 0; idx < body.authors.length; idx++) {
        const a = body.authors[idx];
        const existingAuthor = a.orcid
          ? await tx.author.findFirst({ where: { orcid: a.orcid } })
          : null;
        const author =
          existingAuthor ??
          (await tx.author.create({
            data: {
              fullName: a.fullName,
              affiliation: a.affiliation ?? null,
              country: a.country ?? null,
              email: a.email ?? null,
              orcid: a.orcid ?? null,
            },
          }));

        await tx.articleAuthor.upsert({
          where: { articleId_authorId: { articleId: article.id, authorId: author.id } },
          update: {
            authorOrder: a.authorOrder ?? idx,
            isCorresponding: a.isCorresponding,
            affiliationSnap: a.affiliation ?? null,
            countrySnap: a.country ?? null,
          },
          create: {
            articleId: article.id,
            authorId: author.id,
            authorOrder: a.authorOrder ?? idx,
            isCorresponding: a.isCorresponding,
            affiliationSnap: a.affiliation ?? null,
            countrySnap: a.country ?? null,
          },
        });
      }

      if (body.references.length > 0) {
        await tx.articleReference.createMany({
          data: body.references.map((r, i) => ({
            articleId: article.id,
            order: r.order || i + 1,
            citationText: r.citationText,
            doi: r.doi ?? null,
            url: r.url ?? null,
          })),
        });
      }

      if (body.mainPdfId) {
        await tx.articleFile.create({
          data: { articleId: article.id, mediaFileId: body.mainPdfId, role: 'MAIN_PDF', version: 1, isCurrent: true },
        });
      }
      if (body.thumbnailImageId) {
        await tx.articleFile.create({
          data: { articleId: article.id, mediaFileId: body.thumbnailImageId, role: 'THUMBNAIL', version: 1, isCurrent: true },
        });
      }

      return article;
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'article.created',
      resourceType: 'article',
      resourceId: created.id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { title: created.title, slug: created.slug },
    });

    return this.getOne(created.id, actor);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateArticleSchema))
    body: Record<string, unknown>,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const existing = await this.prisma.article.findFirst({
      where: { id, deletedAt: null },
      include: { articleFiles: { where: { isCurrent: true } } },
    });
    if (!existing) throw new NotFoundException('Article not found');
    assertJournalScope(actor, existing.journalId, JOURNAL_SCOPES.ARTICLES);
    this.supervisory.assertRoutineOrEmergency(actor, emergencyReasonFrom(req), 'modify an article');
    await this.supervisory.assertNotRestricted(actor, existing.journalId, 'ARTICLE');
    if (body.journalId) assertSameJournal(existing.journalId, body.journalId as string, 'journal');
    await this.assertPlacement(existing.journalId, {
      volumeId: body.volumeId as string | null | undefined,
      issueId: body.issueId as string | null | undefined,
    });

    const prevMainPdf = existing.articleFiles.find((f) => f.role === 'MAIN_PDF' && f.isCurrent);
    const isReplacingPdf =
      typeof body.mainPdfId === 'string' &&
      prevMainPdf &&
      body.mainPdfId !== prevMainPdf.mediaFileId;

    const mediaOwner = { journalIds: existing.journalId ? [existing.journalId] : null };
    if (body.mainPdfId !== prevMainPdf?.mediaFileId) {
      await assertLinkablePublicMedia(this.prisma, body.mainPdfId as string | null | undefined, {
        ...mediaOwner,
        kind: 'pdf',
      });
    }
    const currentThumbnail = existing.articleFiles.find((f) => f.role === 'THUMBNAIL');
    if (body.thumbnailImageId !== currentThumbnail?.mediaFileId) {
      await assertLinkablePublicMedia(this.prisma, body.thumbnailImageId as string | null | undefined, {
        ...mediaOwner,
        kind: 'image',
      });
    }

    if (existing.status === 'PUBLISHED' && isReplacingPdf && !body.confirmSubstantiveChange) {
      throw new BadRequestException(
        'Replacing the PDF of a published article requires explicit confirmation (confirmSubstantiveChange: true).',
      );
    }

    if (typeof body.doi === 'string' && body.doi && body.doi !== existing.doi) {
      const dupDoi = await this.prisma.article.findUnique({ where: { doi: body.doi } });
      if (dupDoi) throw new ConflictException(`DOI ${body.doi} is already assigned to another article.`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const scalarData: Record<string, unknown> = {};
      const dateFields = new Set(['publicationDate', 'receivedDate', 'revisedDate', 'acceptedDate']);
      const directFields = [
        'title', 'slug', 'articleType', 'abstract', 'keywords', 'subjectCategory',
        'editorialStatus', 'volumeId', 'issueId', 'publicationYear', 'pageRange',
        'articleNumber', 'doi', 'license', 'copyrightStatement', 'fundingStatement',
        'conflictOfInterest', 'acknowledgements', 'authorContributions',
        'dataAvailability', 'ethicsStatement', 'aiDisclosure',
      ];

      for (const f of directFields) {
        if (body[f] !== undefined) scalarData[f] = body[f];
      }
      for (const df of dateFields) {
        if (body[df] !== undefined) {
          scalarData[df] = body[df] ? new Date(body[df] as string) : null;
        }
      }

      const art = await tx.article.update({
        where: { id },
        data: scalarData,
      });

      if (Array.isArray(body.authors)) {
        await tx.articleAuthor.deleteMany({ where: { articleId: id } });
        const authorsInput = body.authors as Array<{
          fullName: string;
          affiliation?: string | null;
          country?: string | null;
          email?: string | null;
          orcid?: string | null;
          isCorresponding?: boolean;
          authorOrder?: number;
        }>;
        for (let idx = 0; idx < authorsInput.length; idx++) {
          const a = authorsInput[idx];
          const existingAuthor = a.orcid
            ? await tx.author.findFirst({ where: { orcid: a.orcid } })
            : null;
          const author =
            existingAuthor ??
            (await tx.author.create({
              data: {
                fullName: a.fullName,
                affiliation: a.affiliation ?? null,
                country: a.country ?? null,
                email: a.email ?? null,
                orcid: a.orcid ?? null,
              },
            }));
          await tx.articleAuthor.upsert({
            where: { articleId_authorId: { articleId: id, authorId: author.id } },
            update: {
              authorOrder: a.authorOrder ?? idx,
              isCorresponding: Boolean(a.isCorresponding),
              affiliationSnap: a.affiliation ?? null,
              countrySnap: a.country ?? null,
            },
            create: {
              articleId: id,
              authorId: author.id,
              authorOrder: a.authorOrder ?? idx,
              isCorresponding: Boolean(a.isCorresponding),
              affiliationSnap: a.affiliation ?? null,
              countrySnap: a.country ?? null,
            },
          });
        }
      }

      if (Array.isArray(body.references)) {
        await tx.articleReference.deleteMany({ where: { articleId: id } });
        const refs = body.references as Array<{
          order: number;
          citationText: string;
          doi?: string | null;
          url?: string | null;
        }>;
        if (refs.length > 0) {
          await tx.articleReference.createMany({
            data: refs.map((r, i) => ({
              articleId: id,
              order: r.order || i + 1,
              citationText: r.citationText,
              doi: r.doi ?? null,
              url: r.url ?? null,
            })),
          });
        }
      }

      if (body.mainPdfId !== undefined && body.mainPdfId !== prevMainPdf?.mediaFileId) {
        const nextVersion = (prevMainPdf?.version ?? 0) + 1;
        await tx.articleFile.updateMany({
          where: { articleId: id, role: 'MAIN_PDF', isCurrent: true },
          data: { isCurrent: false },
        });
        if (typeof body.mainPdfId === 'string' && body.mainPdfId) {
          await tx.articleFile.create({
            data: {
              articleId: id,
              mediaFileId: body.mainPdfId,
              role: 'MAIN_PDF',
              version: nextVersion,
              isCurrent: true,
            },
          });
        }
      }

      if (body.thumbnailImageId !== undefined) {
        await tx.articleFile.updateMany({
          where: { articleId: id, role: 'THUMBNAIL', isCurrent: true },
          data: { isCurrent: false },
        });
        if (typeof body.thumbnailImageId === 'string' && body.thumbnailImageId) {
          await tx.articleFile.create({
            data: {
              articleId: id,
              mediaFileId: body.thumbnailImageId,
              role: 'THUMBNAIL',
              version: 1,
              isCurrent: true,
            },
          });
        }
      }

      if (existing.status === 'PUBLISHED' || isReplacingPdf) {
        await tx.articleMetadataHistory.create({
          data: {
            articleId: id,
            changedById: actor.id,
            changeType: isReplacingPdf ? 'PDF_REPLACED' : 'METADATA_UPDATED',
            changeReason: (body.changeReason as string | undefined) ?? null,
            changedFields: Object.keys(body) as Prisma.InputJsonValue,
            previousValues: {
              title: existing.title,
              doi: existing.doi,
              pageRange: existing.pageRange,
              mainPdfId: prevMainPdf?.mediaFileId ?? null,
            } as Prisma.InputJsonValue,
          },
        });
      }

      return art;
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: isReplacingPdf ? 'article.pdf_replaced' : 'article.updated',
      resourceType: 'article',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
      metadata: { fields: Object.keys(body), reason: body.changeReason },
    });
    await this.supervisory.reviewLiveChange(
      actor,
      { journalId: updated.journalId, type: 'ARTICLE', id, isLive: updated.status === 'PUBLISHED' },
      'Edited while published.',
    );

    if (existing.status === 'PUBLISHED') {
      await this.revalidation.revalidatePaths(
        ['/', '/articles', '/search', '/current-issue', '/archives', `/article/${updated.slug}`],
        ['articles', 'issues'],
        isReplacingPdf ? 'article.pdf.updated' : 'article.updated',
      );
    }

    return this.getOne(id, actor);
  }

  @Post(':id/publish')
  @RequirePermissions(PERMISSIONS.ARTICLES_PUBLISH)
  async publish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    const scoped = await this.loadScopedArticle(id, actor, JOURNAL_SCOPES.PUBLISH);
    if (scoped.status === 'RETRACTED') {
      throw new ConflictException('A retracted article cannot be published again.');
    }
    const article = await this.prisma.article.findUnique({
      where: { id },
      include: {
        articleAuthors: true,
        articleFiles: { where: { role: 'MAIN_PDF', isCurrent: true }, include: { mediaFile: true } },
      },
    });
    if (!article) throw new NotFoundException('Article not found');
    await this.supervisory.assertApprovedForPublish(
      actor,
      article.journalId,
      'ARTICLE',
      id,
      emergencyReasonFrom(req),
    );
    if (article.articleAuthors.length === 0) {
      throw new BadRequestException('Cannot publish an article without at least one author.');
    }
    const pdf = article.articleFiles[0];
    if (!pdf) throw new BadRequestException('Cannot publish an article without a main PDF file.');
    const exists = await this.storage.exists(pdf.mediaFile.storageKey, pdf.mediaFile.storageProvider as 'local' | 's3');
    if (!exists) throw new BadRequestException('Article PDF file is missing in storage.');

    const updated = await this.prisma.article.update({
      where: { id },
      data: {
        status: 'PUBLISHED',
        editorialStatus: 'COMPLETED',
        publicationDate: article.publicationDate ?? new Date(),
        publishedAt: new Date(),
        unpublishedAt: null,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'article.published',
      resourceType: 'article',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
    await this.supervisory.reviewLiveChange(
      actor,
      { journalId: updated.journalId, type: 'ARTICLE', id, isLive: true },
      'Published without prior approval.',
    );

    await this.revalidation.revalidatePaths(
      ['/', '/articles', '/search', `/article/${updated.slug}`],
      ['articles', 'issues'],
      'article.published',
    );
    return updated;
  }

  @Post(':id/unpublish')
  @RequirePermissions(PERMISSIONS.ARTICLES_PUBLISH)
  async unpublish(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    await this.loadScopedArticle(id, actor, JOURNAL_SCOPES.PUBLISH);
    const updated = await this.prisma.article.update({
      where: { id },
      data: { status: 'UNPUBLISHED', unpublishedAt: new Date() },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'article.unpublished',
      resourceType: 'article',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
    await this.revalidation.revalidatePaths(
      ['/', '/articles', '/search', `/article/${updated.slug}`],
      ['articles', 'issues'],
      'article.unpublished',
    );
    return updated;
  }

  @Post(':id/archive')
  @RequirePermissions(PERMISSIONS.ARTICLES_PUBLISH)
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    await this.loadScopedArticle(id, actor, JOURNAL_SCOPES.PUBLISH);
    const updated = await this.prisma.article.update({
      where: { id },
      data: { status: 'ARCHIVED' },
    });
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'article.archived',
      resourceType: 'article',
      resourceId: id,
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
    await this.revalidation.revalidatePaths(['/', '/articles', `/article/${updated.slug}`]);
    return updated;
  }
}
