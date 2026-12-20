import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Query,
  Res,
  StreamableFile,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import {
  EDITORIAL_ROLE_ORDER,
  JOURNAL_IDENTITY,
  generateCitations,
  type ArticleType,
} from '@ijfma/shared-types';
import { Public } from '../common/decorators';
import { buildPublicMediaUrl } from '../common/media-url';
import { PreviewTokenService } from '../common/preview-token.service';
import { PrismaService } from '../prisma/prisma.module';
import { StorageService } from '../storage/storage.module';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Public()
@Controller('public')
export class PublicController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly storage: StorageService,
    private readonly previewTokens: PreviewTokenService,
  ) {}

  private getApiBaseUrl(): string {
    return this.config.get<string>('API_PUBLIC_URL') || `http://localhost:${this.config.get<string>('PORT') || 4000}`;
  }

  private mapArticleSummary(article: {
    id: string;
    title: string;
    slug: string;
    articleType: string;
    abstract: string;
    keywords: string[];
    subjectCategory: string | null;
    publicationYear: number | null;
    publicationDate: Date | null;
    pageRange: string | null;
    articleNumber: string | null;
    doi: string | null;
    status: string;
    volume?: { volumeNumber: number } | null;
    primaryIssue?: { issueNumber: number; slug: string } | null;
    articleAuthors: Array<{
      authorOrder: number;
      isCorresponding: boolean;
      affiliationSnap: string | null;
      countrySnap: string | null;
      author: { id: string; fullName: string; affiliation: string | null; country: string | null; orcid: string | null };
    }>;
    articleFiles: Array<{ role: string; isCurrent: boolean; mediaFileId: string }>;
  }, displayOrder?: number) {
    const base = this.getApiBaseUrl();
    const pdfFile = article.articleFiles.find((f) => f.role === 'MAIN_PDF' && f.isCurrent);
    const thumbFile = article.articleFiles.find((f) => f.role === 'THUMBNAIL' && f.isCurrent);
    return {
      id: article.id,
      title: article.title,
      slug: article.slug,
      articleType: article.articleType as ArticleType,
      abstract: article.abstract,
      keywords: article.keywords,
      subjectCategory: article.subjectCategory,
      publicationYear: article.publicationYear,
      publicationDate: article.publicationDate?.toISOString() ?? null,
      pageRange: article.pageRange,
      articleNumber: article.articleNumber,
      doi: article.doi,
      ...(displayOrder !== undefined ? { displayOrder } : {}),
      volumeNumber: article.volume?.volumeNumber ?? null,
      issueNumber: article.primaryIssue?.issueNumber ?? null,
      issueSlug: article.primaryIssue?.slug ?? null,
      authors: article.articleAuthors
        .sort((a, b) => a.authorOrder - b.authorOrder)
        .map((aa) => ({
          id: aa.author.id,
          fullName: aa.author.fullName,
          affiliation: aa.affiliationSnap ?? aa.author.affiliation,
          country: aa.countrySnap ?? aa.author.country,
          orcid: aa.author.orcid,
          isCorresponding: aa.isCorresponding,
          authorOrder: aa.authorOrder,
        })),
      pdfUrl: buildPublicMediaUrl(base, pdfFile?.mediaFileId),
      thumbnailUrl: buildPublicMediaUrl(base, thumbFile?.mediaFileId),
      status: article.status,
    };
  }

  @Get('journal')
  async getJournal() {
    const base = this.getApiBaseUrl();
    const s = await this.prisma.journalSettings.findUnique({ where: { id: 'default' } });
    if (!s) {
      return {
        journalName: JOURNAL_IDENTITY.name,
        journalAbbreviation: JOURNAL_IDENTITY.abbreviation,
        tagline: JOURNAL_IDENTITY.tagline,
        logoUrl: null,
        faviconUrl: null,
        journalEmail: null,
        editorialEmail: null,
        technicalEmail: null,
        institutionalAddress: null,
        websiteUrl: null,
        googleFormUrl: null,
        issnPrint: null,
        issnOnline: null,
        publisherName: null,
        indexingInfo: null,
        publicationFrequency: JOURNAL_IDENTITY.frequency,
        language: JOURNAL_IDENTITY.language,
        peerReviewModel: JOURNAL_IDENTITY.peerReviewModel,
        openAccessStatement: 'Open-access scholarly journal.',
        copyrightStatement: 'Copyright and licensing terms are stated per article.',
        licenseName: 'Creative Commons Attribution 4.0 International (CC BY 4.0)',
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        apcFinalized: false,
        apcSubmissionFee: null,
        apcAmount: null,
        apcCurrency: null,
        apcWaiverPolicy: null,
        apcDiscountPolicy: null,
        apcRefundPolicy: null,
        apcPaymentInstructions: null,
        specialIssuesEnabled: false,
        socialLinks: {},
        footerDescription: null,
        seoDefaultTitle: JOURNAL_IDENTITY.name,
        seoDefaultDescription: JOURNAL_IDENTITY.tagline,
      };
    }

    return {
      journalName: s.journalName,
      journalAbbreviation: s.journalAbbreviation,
      tagline: s.tagline,
      logoUrl: buildPublicMediaUrl(base, s.logoFileId),
      faviconUrl: buildPublicMediaUrl(base, s.faviconFileId),
      journalEmail: s.journalEmail,
      editorialEmail: s.editorialEmail,
      technicalEmail: s.technicalEmail,
      institutionalAddress: s.institutionalAddress,
      websiteUrl: s.websiteUrl,
      googleFormUrl: s.googleFormUrl,
      issnPrint: s.issnPrint,
      issnOnline: s.issnOnline,
      publisherName: s.publisherName,
      indexingInfo: s.indexingInfo,
      publicationFrequency: s.publicationFrequency,
      language: s.language,
      peerReviewModel: s.peerReviewModel,
      openAccessStatement: s.openAccessStatement,
      copyrightStatement: s.copyrightStatement,
      licenseName: s.licenseName,
      licenseUrl: s.licenseUrl,
      apcFinalized: s.apcFinalized,
      apcSubmissionFee: s.apcSubmissionFee,
      apcAmount: s.apcAmount,
      apcCurrency: s.apcCurrency,
      apcWaiverPolicy: s.apcWaiverPolicy,
      apcDiscountPolicy: s.apcDiscountPolicy,
      apcRefundPolicy: s.apcRefundPolicy,
      apcPaymentInstructions: s.apcPaymentInstructions,
      specialIssuesEnabled: s.specialIssuesEnabled,
      socialLinks: (s.socialLinks as Record<string, string>) || {},
      footerDescription: s.footerDescription,
      seoDefaultTitle: s.seoDefaultTitle,
      seoDefaultDescription: s.seoDefaultDescription,
    };
  }

  @Get('issues/current')
  async getCurrentIssue() {
    const base = this.getApiBaseUrl();
    const issue = await this.prisma.issue.findFirst({
      where: { status: 'PUBLISHED', isSpecialIssue: false },
      orderBy: [{ publicationDate: 'desc' }, { publicationYear: 'desc' }, { issueNumber: 'desc' }],
      include: {
        volume: true,
        issueArticles: {
          where: { article: { status: { in: ['PUBLISHED', 'RETRACTED'] } } },
          orderBy: { displayOrder: 'asc' },
          include: {
            article: {
              include: {
                volume: { select: { volumeNumber: true } },
                primaryIssue: { select: { issueNumber: true, slug: true } },
                articleAuthors: { include: { author: true }, orderBy: { authorOrder: 'asc' } },
                articleFiles: { where: { isCurrent: true } },
              },
            },
          },
        },
      },
    });

    if (!issue) {
      return { issue: null };
    }

    return {
      issue: {
        id: issue.id,
        slug: issue.slug,
        issueNumber: issue.issueNumber,
        volumeNumber: issue.volume.volumeNumber,
        volumeTitle: issue.volume.title,
        publicationYear: issue.publicationYear,
        publicationDate: issue.publicationDate?.toISOString() ?? null,
        title: issue.title,
        description: issue.description,
        editorialNote: issue.editorialNote,
        coverImageUrl: buildPublicMediaUrl(base, issue.coverImageId),
        issueDoi: issue.issueDoi,
        isSpecialIssue: issue.isSpecialIssue,
        articleCount: issue.issueArticles.length,
        articles: issue.issueArticles.map((ia) => this.mapArticleSummary(ia.article, ia.displayOrder)),
      },
    };
  }

  @Get('issues')
  async listIssues(
    @Query('year') year?: string,
    @Query('volume') volume?: string,
    @Query('issue') issueNum?: string,
    @Query('special') special?: string,
    @Query('q') q?: string,
    @Query('page') pageStr?: string,
    @Query('limit') limitStr?: string,
  ) {
    const base = this.getApiBaseUrl();
    const page = Math.max(1, Number(pageStr) || 1);
    const limit = Math.min(50, Math.max(1, Number(limitStr) || 20));
    const where: Record<string, unknown> = { status: 'PUBLISHED' };

    if (year && Number.isInteger(Number(year))) where.publicationYear = Number(year);
    if (issueNum && Number.isInteger(Number(issueNum))) where.issueNumber = Number(issueNum);
    if (special === 'true') where.isSpecialIssue = true;
    if (special === 'false') where.isSpecialIssue = false;
    if (volume && Number.isInteger(Number(volume))) where.volume = { volumeNumber: Number(volume) };
    if (q && q.trim()) {
      where.OR = [
        { title: { contains: q.trim(), mode: 'insensitive' } },
        { description: { contains: q.trim(), mode: 'insensitive' } },
      ];
    }

    const [total, items, allYears] = await Promise.all([
      this.prisma.issue.count({ where }),
      this.prisma.issue.findMany({
        where,
        orderBy: [{ publicationYear: 'desc' }, { volume: { volumeNumber: 'desc' } }, { issueNumber: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          volume: true,
          _count: {
            select: {
              issueArticles: {
                where: { article: { status: { in: ['PUBLISHED', 'RETRACTED'] } } },
              },
            },
          },
        },
      }),
      this.prisma.issue.findMany({
        where: { status: 'PUBLISHED' },
        select: { publicationYear: true, volume: { select: { volumeNumber: true } } },
        distinct: ['publicationYear'],
        orderBy: { publicationYear: 'desc' },
      }),
    ]);

    return {
      data: items.map((issue) => ({
        id: issue.id,
        slug: issue.slug,
        issueNumber: issue.issueNumber,
        volumeNumber: issue.volume.volumeNumber,
        volumeTitle: issue.volume.title,
        publicationYear: issue.publicationYear,
        publicationDate: issue.publicationDate?.toISOString() ?? null,
        title: issue.title,
        description: issue.description,
        editorialNote: issue.editorialNote,
        coverImageUrl: buildPublicMediaUrl(base, issue.coverImageId),
        issueDoi: issue.issueDoi,
        isSpecialIssue: issue.isSpecialIssue,
        articleCount: issue._count.issueArticles,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        availableYears: Array.from(new Set(allYears.map((y) => y.publicationYear))),
      },
    };
  }

  @Get('issues/:slug')
  async getIssueBySlug(@Param('slug') slug: string) {
    const base = this.getApiBaseUrl();
    const issue = await this.prisma.issue.findFirst({
      where: { slug, status: 'PUBLISHED' },
      include: {
        volume: true,
        issueArticles: {
          where: { article: { status: { in: ['PUBLISHED', 'RETRACTED'] } } },
          orderBy: { displayOrder: 'asc' },
          include: {
            article: {
              include: {
                volume: { select: { volumeNumber: true } },
                primaryIssue: { select: { issueNumber: true, slug: true } },
                articleAuthors: { include: { author: true }, orderBy: { authorOrder: 'asc' } },
                articleFiles: { where: { isCurrent: true } },
              },
            },
          },
        },
      },
    });
    if (!issue) throw new NotFoundException('Published issue not found');

    return {
      id: issue.id,
      slug: issue.slug,
      issueNumber: issue.issueNumber,
      volumeNumber: issue.volume.volumeNumber,
      volumeTitle: issue.volume.title,
      publicationYear: issue.publicationYear,
      publicationDate: issue.publicationDate?.toISOString() ?? null,
      title: issue.title,
      description: issue.description,
      editorialNote: issue.editorialNote,
      coverImageUrl: buildPublicMediaUrl(base, issue.coverImageId),
      issueDoi: issue.issueDoi,
      isSpecialIssue: issue.isSpecialIssue,
      articleCount: issue.issueArticles.length,
      articles: issue.issueArticles.map((ia) => this.mapArticleSummary(ia.article, ia.displayOrder)),
    };
  }

  @Get('articles')
  async listArticles(
    @Query('page') pageStr?: string,
    @Query('limit') limitStr?: string,
    @Query('category') category?: string,
    @Query('type') type?: string,
    @Query('year') year?: string,
  ) {
    const page = Math.max(1, Number(pageStr) || 1);
    const limit = Math.min(50, Math.max(1, Number(limitStr) || 12));
    const where: Record<string, unknown> = { status: { in: ['PUBLISHED', 'RETRACTED'] } };

    if (category && category.trim()) where.subjectCategory = category.trim();
    if (type && type.trim()) where.articleType = type.trim();
    if (year && Number.isInteger(Number(year))) where.publicationYear = Number(year);

    const [total, items] = await Promise.all([
      this.prisma.article.count({ where }),
      this.prisma.article.findMany({
        where,
        orderBy: [{ publicationDate: 'desc' }, { publishedAt: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          volume: { select: { volumeNumber: true } },
          primaryIssue: { select: { issueNumber: true, slug: true } },
          articleAuthors: { include: { author: true }, orderBy: { authorOrder: 'asc' } },
          articleFiles: { where: { isCurrent: true } },
        },
      }),
    ]);

    return {
      data: items.map((a) => this.mapArticleSummary(a)),
      meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  @Get('articles/:slug')
  async getArticleBySlug(@Param('slug') slug: string) {
    const base = this.getApiBaseUrl();
    const article = await this.prisma.article.findFirst({
      where: { slug, status: { in: ['PUBLISHED', 'RETRACTED'] } },
      include: {
        volume: true,
        primaryIssue: true,
        articleAuthors: { include: { author: true }, orderBy: { authorOrder: 'asc' } },
        articleFiles: { where: { isCurrent: true }, include: { mediaFile: true } },
        references: { orderBy: { order: 'asc' } },
      },
    });
    if (!article) throw new NotFoundException('Published article not found');

    const settings = await this.prisma.journalSettings.findUnique({ where: { id: 'default' } });
    const siteUrl = settings?.websiteUrl?.replace(/\/$/, '') || null;

    const related = await this.prisma.article.findMany({
      where: {
        id: { not: article.id },
        status: 'PUBLISHED',
        ...(article.subjectCategory ? { subjectCategory: article.subjectCategory } : {}),
      },
      orderBy: { publicationDate: 'desc' },
      take: 4,
      include: {
        volume: { select: { volumeNumber: true } },
        primaryIssue: { select: { issueNumber: true, slug: true } },
        articleAuthors: { include: { author: true }, orderBy: { authorOrder: 'asc' } },
        articleFiles: { where: { isCurrent: true } },
      },
    });

    const summary = this.mapArticleSummary(article);
    const citations = generateCitations({
      title: article.title,
      authors: summary.authors.map((a) => ({ fullName: a.fullName })),
      publicationYear: article.publicationYear,
      volumeNumber: article.volume?.volumeNumber ?? null,
      issueNumber: article.primaryIssue?.issueNumber ?? null,
      pageRange: article.pageRange,
      articleNumber: article.articleNumber,
      doi: article.doi,
      journalName: settings?.journalName || JOURNAL_IDENTITY.name,
      journalAbbreviation: settings?.journalAbbreviation || JOURNAL_IDENTITY.abbreviation,
      url: siteUrl ? `${siteUrl}/article/${article.slug}` : null,
    });

    return {
      ...summary,
      receivedDate: article.receivedDate?.toISOString() ?? null,
      revisedDate: article.revisedDate?.toISOString() ?? null,
      acceptedDate: article.acceptedDate?.toISOString() ?? null,
      license: article.license ?? settings?.licenseName ?? null,
      copyrightStatement: article.copyrightStatement ?? settings?.copyrightStatement ?? null,
      fundingStatement: article.fundingStatement,
      conflictOfInterest: article.conflictOfInterest,
      acknowledgements: article.acknowledgements,
      authorContributions: article.authorContributions,
      dataAvailability: article.dataAvailability,
      ethicsStatement: article.ethicsStatement,
      aiDisclosure: article.aiDisclosure,
      retractionNotice: article.retractionNotice,
      supplementaryFiles: article.articleFiles
        .filter((f) => f.role === 'SUPPLEMENTARY' && f.mediaFile.visibility === 'PUBLIC')
        .map((f) => ({
          id: f.id,
          label: f.label || f.mediaFile.originalName,
          fileUrl: buildPublicMediaUrl(base, f.mediaFileId) || '',
          mimeType: f.mediaFile.mimeType,
          fileSize: f.mediaFile.sizeBytes,
        })),
      references: article.references.map((r) => ({
        id: r.id,
        order: r.order,
        citationText: r.citationText,
        doi: r.doi,
        url: r.url,
      })),
      issue:
        article.primaryIssue && article.volume
          ? {
              id: article.primaryIssue.id,
              slug: article.primaryIssue.slug,
              title: article.primaryIssue.title,
              issueNumber: article.primaryIssue.issueNumber,
              volumeNumber: article.volume.volumeNumber,
              publicationYear: article.primaryIssue.publicationYear,
              publicationDate: article.primaryIssue.publicationDate?.toISOString() ?? null,
            }
          : null,
      relatedArticles: related.map((r) => this.mapArticleSummary(r)),
      citations,
    };
  }

  @Get('search')
  async search(
    @Query('q') q?: string,
    @Query('field') field?: string,
    @Query('year') year?: string,
    @Query('type') type?: string,
    @Query('category') category?: string,
    @Query('volume') volume?: string,
    @Query('issue') issueNum?: string,
    @Query('sort') sort?: string,
    @Query('page') pageStr?: string,
    @Query('limit') limitStr?: string,
  ) {
    const query = (q || '').trim();
    const page = Math.max(1, Number(pageStr) || 1);
    const limit = Math.min(50, Math.max(1, Number(limitStr) || 12));

    const where: Record<string, unknown> = { status: { in: ['PUBLISHED', 'RETRACTED'] } };
    if (year && Number.isInteger(Number(year))) where.publicationYear = Number(year);
    if (type && type.trim()) where.articleType = type.trim();
    if (category && category.trim()) where.subjectCategory = category.trim();
    if (volume && Number.isInteger(Number(volume))) {
      where.volume = { volumeNumber: Number(volume) };
    }
    if (issueNum && Number.isInteger(Number(issueNum))) {
      where.primaryIssue = { issueNumber: Number(issueNum) };
    }

    if (query) {
      if (field === 'title') {
        where.title = { contains: query, mode: 'insensitive' };
      } else if (field === 'author') {
        where.articleAuthors = {
          some: { author: { fullName: { contains: query, mode: 'insensitive' } } },
        };
      } else if (field === 'keyword') {
        where.keywords = { has: query };
      } else if (field === 'doi') {
        where.doi = { contains: query, mode: 'insensitive' };
      } else {
        where.OR = [
          { title: { contains: query, mode: 'insensitive' } },
          { abstract: { contains: query, mode: 'insensitive' } },
          { doi: { contains: query, mode: 'insensitive' } },
          { subjectCategory: { contains: query, mode: 'insensitive' } },
          { keywords: { hasSome: [query, query.toLowerCase()] } },
          {
            articleAuthors: {
              some: { author: { fullName: { contains: query, mode: 'insensitive' } } },
            },
          },
        ];
      }
    }

    const orderBy =
      sort === 'oldest'
        ? [{ publicationDate: 'asc' as const }, { publishedAt: 'asc' as const }]
        : [{ publicationDate: 'desc' as const }, { publishedAt: 'desc' as const }];

    const [total, items, facetRows] = await Promise.all([
      this.prisma.article.count({ where }),
      this.prisma.article.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          volume: { select: { volumeNumber: true } },
          primaryIssue: { select: { issueNumber: true, slug: true } },
          articleAuthors: { include: { author: true }, orderBy: { authorOrder: 'asc' } },
          articleFiles: { where: { isCurrent: true } },
        },
      }),
      this.prisma.article.findMany({
        where: { status: { in: ['PUBLISHED', 'RETRACTED'] } },
        select: {
          publicationYear: true,
          articleType: true,
          subjectCategory: true,
          volume: { select: { volumeNumber: true } },
        },
      }),
    ]);

    const yearsSet = new Set<number>();
    const volumesSet = new Set<number>();
    const typesSet = new Set<string>();
    const categoriesSet = new Set<string>();
    for (const r of facetRows) {
      if (r.publicationYear) yearsSet.add(r.publicationYear);
      if (r.volume?.volumeNumber) volumesSet.add(r.volume.volumeNumber);
      typesSet.add(r.articleType);
      if (r.subjectCategory) categoriesSet.add(r.subjectCategory);
    }

    return {
      data: items.map((a) => this.mapArticleSummary(a)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        query,
        facets: {
          years: Array.from(yearsSet).sort((a, b) => b - a),
          volumes: Array.from(volumesSet).sort((a, b) => b - a),
          types: Array.from(typesSet),
          categories: Array.from(categoriesSet).sort(),
        },
      },
    };
  }

  @Get('preview')
  async getPreview(
    @Query('token') token: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');

    if (!token) throw new UnauthorizedException('Preview token is required');
    const verified = this.previewTokens.verifyToken(token);
    if (!verified) throw new UnauthorizedException('Preview token is invalid or has expired');

    const base = this.getApiBaseUrl();

    if (verified.kind === 'issue') {
      const issue = await this.prisma.issue.findUnique({
        where: { id: verified.id },
        include: {
          volume: true,
          issueArticles: {
            orderBy: { displayOrder: 'asc' },
            include: {
              article: {
                include: {
                  volume: { select: { volumeNumber: true } },
                  primaryIssue: { select: { issueNumber: true, slug: true } },
                  articleAuthors: { include: { author: true }, orderBy: { authorOrder: 'asc' } },
                  articleFiles: { where: { isCurrent: true } },
                },
              },
            },
          },
        },
      });
      if (!issue) throw new NotFoundException('Preview issue not found');
      return {
        kind: 'issue' as const,
        status: issue.status,
        issue: {
          id: issue.id,
          slug: issue.slug,
          issueNumber: issue.issueNumber,
          volumeNumber: issue.volume.volumeNumber,
          volumeTitle: issue.volume.title,
          publicationYear: issue.publicationYear,
          publicationDate: issue.publicationDate?.toISOString() ?? null,
          title: issue.title,
          description: issue.description,
          editorialNote: issue.editorialNote,
          coverImageUrl: buildPublicMediaUrl(base, issue.coverImageId),
          issueDoi: issue.issueDoi,
          isSpecialIssue: issue.isSpecialIssue,
          articleCount: issue.issueArticles.length,
          articles: issue.issueArticles.map((ia) =>
            this.mapArticleSummary(ia.article, ia.displayOrder),
          ),
        },
      };
    }

    const article = await this.prisma.article.findUnique({
      where: { id: verified.id },
      include: {
        volume: true,
        primaryIssue: true,
        articleAuthors: { include: { author: true }, orderBy: { authorOrder: 'asc' } },
        articleFiles: { where: { isCurrent: true }, include: { mediaFile: true } },
        references: { orderBy: { order: 'asc' } },
      },
    });
    if (!article) throw new NotFoundException('Preview article not found');

    const settings = await this.prisma.journalSettings.findUnique({ where: { id: 'default' } });
    const summary = this.mapArticleSummary(article);
    const citations = generateCitations({
      title: article.title,
      authors: summary.authors.map((a) => ({ fullName: a.fullName })),
      publicationYear: article.publicationYear,
      volumeNumber: article.volume?.volumeNumber ?? null,
      issueNumber: article.primaryIssue?.issueNumber ?? null,
      pageRange: article.pageRange,
      articleNumber: article.articleNumber,
      doi: article.doi,
      journalName: settings?.journalName || JOURNAL_IDENTITY.name,
      journalAbbreviation: settings?.journalAbbreviation || JOURNAL_IDENTITY.abbreviation,
      url: null,
    });

    return {
      kind: 'article' as const,
      status: article.status,
      article: {
        ...summary,
        receivedDate: article.receivedDate?.toISOString() ?? null,
        revisedDate: article.revisedDate?.toISOString() ?? null,
        acceptedDate: article.acceptedDate?.toISOString() ?? null,
        license: article.license ?? settings?.licenseName ?? null,
        copyrightStatement: article.copyrightStatement ?? settings?.copyrightStatement ?? null,
        fundingStatement: article.fundingStatement,
        conflictOfInterest: article.conflictOfInterest,
        acknowledgements: article.acknowledgements,
        authorContributions: article.authorContributions,
        dataAvailability: article.dataAvailability,
        ethicsStatement: article.ethicsStatement,
        aiDisclosure: article.aiDisclosure,
        retractionNotice: article.retractionNotice,
        supplementaryFiles: article.articleFiles
          .filter((f) => f.role === 'SUPPLEMENTARY' && f.mediaFile.visibility === 'PUBLIC')
          .map((f) => ({
            id: f.id,
            label: f.label || f.mediaFile.originalName,
            fileUrl: buildPublicMediaUrl(base, f.mediaFileId) || '',
            mimeType: f.mediaFile.mimeType,
            fileSize: f.mediaFile.sizeBytes,
          })),
        references: article.references.map((r) => ({
          id: r.id,
          order: r.order,
          citationText: r.citationText,
          doi: r.doi,
          url: r.url,
        })),
        issue:
          article.primaryIssue && article.volume
            ? {
                id: article.primaryIssue.id,
                slug: article.primaryIssue.slug,
                title: article.primaryIssue.title,
                issueNumber: article.primaryIssue.issueNumber,
                volumeNumber: article.volume.volumeNumber,
                publicationYear: article.primaryIssue.publicationYear,
                publicationDate: article.primaryIssue.publicationDate?.toISOString() ?? null,
              }
            : null,
        relatedArticles: [],
        citations,
      },
    };
  }

  @Get('editorial-board')
  async getEditorialBoard() {
    const base = this.getApiBaseUrl();
    const members = await this.prisma.editorialBoardMember.findMany({
      where: { isActive: true },
      orderBy: [{ displayOrder: 'asc' }, { fullName: 'asc' }],
    });

    members.sort(
      (a, b) =>
        EDITORIAL_ROLE_ORDER.indexOf(a.role) - EDITORIAL_ROLE_ORDER.indexOf(b.role) ||
        a.displayOrder - b.displayOrder,
    );

    return {
      data: members.map((m) => ({
        id: m.id,
        fullName: m.fullName,
        photoUrl: buildPublicMediaUrl(base, m.photoFileId),
        academicDesignation: m.academicDesignation,
        department: m.department,
        institution: m.institution,
        country: m.country,
        biography: m.biography,
        researchInterests: m.researchInterests,
        orcidUrl: m.orcidUrl,
        institutionalProfileUrl: m.institutionalProfileUrl,
        publicEmail: m.publicEmail,
        role: m.role,
        displayOrder: m.displayOrder,
      })),
    };
  }

  @Get('pages')
  async listPages(@Query('category') category?: string) {
    const pages = await this.prisma.journalPage.findMany({
      where: {
        isPublished: true,
        ...(category ? { category: category as 'ABOUT' | 'ETHICS' | 'AUTHOR' | 'POLICY' | 'GENERAL' } : {}),
      },
      orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }],
      select: {
        id: true,
        slug: true,
        title: true,
        category: true,
        summary: true,
        displayOrder: true,
        updatedAt: true,
      },
    });
    return { data: pages };
  }

  @Get('pages/:slug')
  async getPageBySlug(@Param('slug') slug: string) {
    const page = await this.prisma.journalPage.findFirst({
      where: { slug, isPublished: true },
    });
    if (!page) throw new NotFoundException('Page not found');
    return {
      id: page.id,
      slug: page.slug,
      title: page.title,
      category: page.category,
      summary: page.summary,
      contentHtml: page.contentHtml,
      seoTitle: page.seoTitle,
      seoDescription: page.seoDescription,
      updatedAt: page.updatedAt.toISOString(),
    };
  }

  @Get('announcements')
  async listAnnouncements(@Query('limit') limitStr?: string) {
    const base = this.getApiBaseUrl();
    const now = new Date();
    const limit = Math.min(30, Math.max(1, Number(limitStr) || 10));
    const items = await this.prisma.announcement.findMany({
      where: {
        isPublished: true,
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gte: now } }] }],
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });
    return {
      data: items.map((item) => ({
        id: item.id,
        type: item.type,
        title: item.title,
        description: item.description,
        imageUrl: buildPublicMediaUrl(base, item.imageFileId),
        linkUrl: item.linkUrl,
        startsAt: item.startsAt?.toISOString() ?? null,
        expiresAt: item.expiresAt?.toISOString() ?? null,
        priority: item.priority,
        createdAt: item.createdAt.toISOString(),
      })),
    };
  }

  @Get('media/:id')
  async servePublicMedia(
    @Param('id') id: string,
    @Query('download') download: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!UUID_REGEX.test(id)) throw new NotFoundException('Media file not found');
    const file = await this.prisma.mediaFile.findFirst({
      where: { id, visibility: 'PUBLIC', deletedAt: null },
    });
    if (!file) throw new NotFoundException('Media file not found');

    const buffer = await this.storage.readFileBuffer(file.storageKey, file.storageProvider as 'local' | 's3');
    const safeName = file.originalName.replace(/[^\w.-]/g, '_').slice(0, 120);
    const disposition = download === '1' ? 'attachment' : 'inline';

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return new StreamableFile(buffer);
  }

  @Get('sitemap-data')
  async getSitemapData() {
    const [issues, articles, pages] = await Promise.all([
      this.prisma.issue.findMany({
        where: { status: 'PUBLISHED' },
        select: { slug: true, updatedAt: true },
      }),
      this.prisma.article.findMany({
        where: { status: { in: ['PUBLISHED', 'RETRACTED'] } },
        select: { slug: true, updatedAt: true },
      }),
      this.prisma.journalPage.findMany({
        where: { isPublished: true },
        select: { slug: true, updatedAt: true },
      }),
    ]);
    return { issues, articles, pages };
  }

  @Get('rss-data')
  async getRssData() {
    const articles = await this.prisma.article.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: [{ publicationDate: 'desc' }, { publishedAt: 'desc' }],
      take: 25,
      select: {
        slug: true,
        title: true,
        abstract: true,
        publicationDate: true,
        publishedAt: true,
        doi: true,
        articleAuthors: {
          orderBy: { authorOrder: 'asc' },
          select: { author: { select: { fullName: true } } },
        },
      },
    });
    return {
      articles: articles.map((a) => ({
        slug: a.slug,
        title: a.title,
        abstract: a.abstract,
        pubDate: (a.publicationDate ?? a.publishedAt ?? new Date()).toISOString(),
        doi: a.doi,
        authors: a.articleAuthors.map((aa) => aa.author.fullName),
      })),
    };
  }
}
