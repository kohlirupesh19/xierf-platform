import {
  BadRequestException,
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
import type { JournalSettings, Prisma } from '@prisma/client';
import type { Response } from 'express';
import {
  ARTICLE_TYPE_LABELS,
  EDITORIAL_ROLE_ORDER,
  JOURNAL_IDENTITY,
  generateCitations,
  type ArticleType,
} from '@ijfma/shared-types';
import { Public } from '../common/decorators';
import { articlesByAuthor } from '../common/article-search';
import { parseNumberFilter, parsePage } from '../common/query';
import { timedCache } from '../common/timed-cache';
import { buildPublicMediaUrl } from '../common/media-url';
import { PreviewTokenService } from '../common/preview-token.service';
import { PrismaService } from '../prisma/prisma.module';
import { streamStoredFile } from '../storage/file-response';
import { StorageService } from '../storage/storage.module';
import { PUBLIC_JOURNAL_INCLUDE, serializeJournalDetail } from './journal-serializer';
import {
  JOURNAL_REF_SELECT,
  ON_PUBLIC_JOURNAL_OR_PLATFORM,
  PUBLIC_ARTICLE_WHERE,
  PUBLIC_BOARD_MEMBER_WHERE,
  PUBLIC_ISSUE_WHERE,
  PUBLIC_JOURNAL_WHERE,
} from './public-filters';

const ARTICLE_SUMMARY_INCLUDE = {
  journal: { select: JOURNAL_REF_SELECT },
  volume: { select: { volumeNumber: true } },
  primaryIssue: { select: { issueNumber: true, slug: true } },
  articleAuthors: { include: { author: true }, orderBy: { authorOrder: 'asc' } },
  articleFiles: { where: { isCurrent: true } },
} satisfies Prisma.ArticleInclude;

const ARTICLE_DETAIL_INCLUDE = {
  journal: { select: JOURNAL_REF_SELECT },
  volume: true,
  primaryIssue: true,
  articleAuthors: { include: { author: true }, orderBy: { authorOrder: 'asc' } },
  articleFiles: { where: { isCurrent: true }, include: { mediaFile: true } },
  references: { orderBy: { order: 'asc' } },
} satisfies Prisma.ArticleInclude;

const issueDetailInclude = (articleFilter: Prisma.ArticleWhereInput) =>
  ({
    journal: { select: JOURNAL_REF_SELECT },
    volume: true,
    issueArticles: {
      where: { article: articleFilter },
      orderBy: { displayOrder: 'asc' },
      include: { article: { include: ARTICLE_SUMMARY_INCLUDE } },
    },
  }) satisfies Prisma.IssueInclude;

type ArticleDetailRow = Prisma.ArticleGetPayload<{ include: typeof ARTICLE_DETAIL_INCLUDE }>;
type IssueDetailRow = Prisma.IssueGetPayload<{ include: ReturnType<typeof issueDetailInclude> }>;

const MAX_SEARCH_LENGTH = 200;
const SEARCH_FACETS_TTL_MS = 60_000;

function parseArticleType(raw: string): ArticleType {
  const value = raw.trim();
  if (!Object.hasOwn(ARTICLE_TYPE_LABELS, value)) throw new BadRequestException('Unknown article type.');
  return value as ArticleType;
}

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
    journal?: Prisma.JournalGetPayload<{ select: typeof JOURNAL_REF_SELECT }> | null;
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
      journal: article.journal ?? null,
    };
  }

  private mapIssueDetail(issue: IssueDetailRow) {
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
      coverImageUrl: buildPublicMediaUrl(this.getApiBaseUrl(), issue.coverImageId),
      issueDoi: issue.issueDoi,
      isSpecialIssue: issue.isSpecialIssue,
      journal: issue.journal,
      articleCount: issue.issueArticles.length,
      articles: issue.issueArticles.map((ia) => this.mapArticleSummary(ia.article, ia.displayOrder)),
    };
  }

  /** Citations and licensing come from the article's own journal; site settings only cover legacy records. */
  private mapArticleDetail(article: ArticleDetailRow, settings: JournalSettings | null, articleUrl: string | null) {
    const base = this.getApiBaseUrl();
    const summary = this.mapArticleSummary(article);
    const { journal } = article;
    return {
      ...summary,
      subtitle: article.subtitle,
      receivedDate: article.receivedDate?.toISOString() ?? null,
      revisedDate: article.revisedDate?.toISOString() ?? null,
      acceptedDate: article.acceptedDate?.toISOString() ?? null,
      license: article.license ?? (journal ? journal.licenseName : settings?.licenseName) ?? null,
      copyrightStatement:
        article.copyrightStatement ?? (journal ? journal.copyrightPolicy : settings?.copyrightStatement) ?? null,
      fundingStatement: article.fundingStatement,
      conflictOfInterest: article.conflictOfInterest,
      acknowledgements: article.acknowledgements,
      authorContributions: article.authorContributions,
      dataAvailability: article.dataAvailability,
      ethicsStatement: article.ethicsStatement,
      aiDisclosure: article.aiDisclosure,
      isCorrected: article.isCorrected,
      correctionNotice: article.correctionNotice,
      retractedAt: article.retractedAt?.toISOString() ?? null,
      retractionNotice: article.retractionNotice,
      supplementaryFiles: article.articleFiles
        .filter(
          (f) => f.role === 'SUPPLEMENTARY' && f.mediaFile.visibility === 'PUBLIC' && !f.mediaFile.deletedAt,
        )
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
      citations: generateCitations({
        title: article.title,
        authors: summary.authors.map((a) => ({ fullName: a.fullName })),
        publicationYear: article.publicationYear,
        volumeNumber: article.volume?.volumeNumber ?? null,
        issueNumber: article.primaryIssue?.issueNumber ?? null,
        pageRange: article.pageRange,
        articleNumber: article.articleNumber,
        doi: article.doi,
        journalName: journal?.name ?? settings?.journalName,
        journalAbbreviation: journal?.standardAbbreviation ?? settings?.journalAbbreviation,
        url: articleUrl,
      }),
    };
  }

  private getSettings(): Promise<JournalSettings | null> {
    return this.prisma.journalSettings.findUnique({ where: { id: 'default' } });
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
    const issue = await this.prisma.issue.findFirst({
      where: { ...PUBLIC_ISSUE_WHERE, isSpecialIssue: false },
      orderBy: [{ publicationDate: 'desc' }, { publicationYear: 'desc' }, { issueNumber: 'desc' }],
      include: issueDetailInclude(PUBLIC_ARTICLE_WHERE),
    });
    return { issue: issue ? this.mapIssueDetail(issue) : null };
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
    const { page, limit, skip } = parsePage(pageStr, limitStr, { defaultLimit: 20, maxLimit: 50 });
    const where: Prisma.IssueWhereInput = { ...PUBLIC_ISSUE_WHERE };

    where.publicationYear = parseNumberFilter(year);
    where.issueNumber = parseNumberFilter(issueNum);
    if (special === 'true') where.isSpecialIssue = true;
    if (special === 'false') where.isSpecialIssue = false;
    const volumeNumber = parseNumberFilter(volume);
    if (volumeNumber !== undefined) where.volume = { volumeNumber };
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
        skip,
        take: limit,
        include: {
          journal: { select: JOURNAL_REF_SELECT },
          volume: true,
          _count: { select: { issueArticles: { where: { article: PUBLIC_ARTICLE_WHERE } } } },
        },
      }),
      this.prisma.issue.findMany({
        where: PUBLIC_ISSUE_WHERE,
        select: { publicationYear: true },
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
        journal: issue.journal,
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
    const issue = await this.prisma.issue.findFirst({
      where: { slug, ...PUBLIC_ISSUE_WHERE },
      include: issueDetailInclude(PUBLIC_ARTICLE_WHERE),
    });
    if (!issue) throw new NotFoundException('Published issue not found');
    return this.mapIssueDetail(issue);
  }

  @Get('articles')
  async listArticles(
    @Query('page') pageStr?: string,
    @Query('limit') limitStr?: string,
    @Query('category') category?: string,
    @Query('type') type?: string,
    @Query('year') year?: string,
  ) {
    const { page, limit, skip } = parsePage(pageStr, limitStr, { defaultLimit: 12, maxLimit: 50 });
    const where: Prisma.ArticleWhereInput = { ...PUBLIC_ARTICLE_WHERE };

    if (category && category.trim()) where.subjectCategory = category.trim();
    if (type && type.trim()) where.articleType = parseArticleType(type);
    where.publicationYear = parseNumberFilter(year);

    const [total, items] = await Promise.all([
      this.prisma.article.count({ where }),
      this.prisma.article.findMany({
        where,
        orderBy: [{ publicationDate: 'desc' }, { publishedAt: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
        include: ARTICLE_SUMMARY_INCLUDE,
      }),
    ]);

    return {
      data: items.map((a) => this.mapArticleSummary(a)),
      meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  @Get('articles/:slug')
  async getArticleBySlug(@Param('slug') slug: string) {
    const [article, settings] = await Promise.all([
      this.prisma.article.findFirst({ where: { slug, ...PUBLIC_ARTICLE_WHERE }, include: ARTICLE_DETAIL_INCLUDE }),
      this.getSettings(),
    ]);
    if (!article) throw new NotFoundException('Published article not found');

    const related = await this.prisma.article.findMany({
      where: {
        ...PUBLIC_ARTICLE_WHERE,
        id: { not: article.id },
        status: 'PUBLISHED',
        ...(article.journalId ? { journalId: article.journalId } : {}),
        ...(article.subjectCategory ? { subjectCategory: article.subjectCategory } : {}),
      },
      orderBy: { publicationDate: 'desc' },
      take: 4,
      include: ARTICLE_SUMMARY_INCLUDE,
    });
    const siteUrl = settings?.websiteUrl?.replace(/\/$/, '') || null;
    return {
      ...this.mapArticleDetail(article, settings, siteUrl ? `${siteUrl}/article/${article.slug}` : null),
      relatedArticles: related.map((r) => this.mapArticleSummary(r)),
    };
  }

  /** The filter choices next to the search. They cover every published article, whatever the search term is. */
  private readonly searchFacets = timedCache(async () => {
    const [years, types, categories, volumes] = await Promise.all([
      this.prisma.article.groupBy({
        by: ['publicationYear'],
        where: { ...PUBLIC_ARTICLE_WHERE, publicationYear: { not: null } },
        orderBy: { publicationYear: 'desc' },
      }),
      this.prisma.article.groupBy({ by: ['articleType'], where: PUBLIC_ARTICLE_WHERE }),
      this.prisma.article.groupBy({
        by: ['subjectCategory'],
        where: { ...PUBLIC_ARTICLE_WHERE, subjectCategory: { not: null } },
        orderBy: { subjectCategory: 'asc' },
      }),
      this.prisma.volume.findMany({
        where: { articles: { some: PUBLIC_ARTICLE_WHERE } },
        distinct: ['volumeNumber'],
        orderBy: { volumeNumber: 'desc' },
        select: { volumeNumber: true },
      }),
    ]);
    return {
      years: years.map((y) => y.publicationYear),
      volumes: volumes.map((v) => v.volumeNumber),
      types: types.map((t) => t.articleType),
      categories: categories.map((c) => c.subjectCategory),
    };
  }, SEARCH_FACETS_TTL_MS);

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
    const query = (q || '').trim().slice(0, MAX_SEARCH_LENGTH);
    const { page, limit, skip } = parsePage(pageStr, limitStr, { defaultLimit: 12, maxLimit: 50 });

    const where: Prisma.ArticleWhereInput = { ...PUBLIC_ARTICLE_WHERE };
    where.publicationYear = parseNumberFilter(year);
    if (type && type.trim()) where.articleType = parseArticleType(type);
    if (category && category.trim()) where.subjectCategory = category.trim();
    const volumeNumber = parseNumberFilter(volume);
    if (volumeNumber !== undefined) where.volume = { volumeNumber };
    const issueNumber = parseNumberFilter(issueNum);
    if (issueNumber !== undefined) where.primaryIssue = { issueNumber };

    if (query) {
      if (field === 'title') {
        where.title = { contains: query, mode: 'insensitive' };
      } else if (field === 'author') {
        Object.assign(where, await articlesByAuthor(this.prisma, query));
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
          await articlesByAuthor(this.prisma, query),
        ];
      }
    }

    const orderBy =
      sort === 'oldest'
        ? [{ publicationDate: 'asc' as const }, { publishedAt: 'asc' as const }]
        : [{ publicationDate: 'desc' as const }, { publishedAt: 'desc' as const }];

    const [total, items, facets] = await Promise.all([
      this.prisma.article.count({ where }),
      this.prisma.article.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        include: ARTICLE_SUMMARY_INCLUDE,
      }),
      this.searchFacets(),
    ]);

    return {
      data: items.map((a) => this.mapArticleSummary(a)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        query,
        facets,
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

    if (verified.kind === 'journal') {
      const journal = await this.prisma.journal.findFirst({
        where: { id: verified.id, deletedAt: null },
        include: PUBLIC_JOURNAL_INCLUDE,
      });
      if (!journal) throw new NotFoundException('Preview journal not found');
      const mediaUrl = (id?: string | null) => buildPublicMediaUrl(this.getApiBaseUrl(), id);
      return { kind: 'journal' as const, status: journal.status, journal: serializeJournalDetail(journal, mediaUrl) };
    }

    if (verified.kind === 'issue') {
      const issue = await this.prisma.issue.findUnique({
        where: { id: verified.id },
        include: issueDetailInclude({ deletedAt: null }),
      });
      if (!issue) throw new NotFoundException('Preview issue not found');
      return { kind: 'issue' as const, status: issue.status, issue: this.mapIssueDetail(issue) };
    }

    const [article, settings] = await Promise.all([
      this.prisma.article.findFirst({
        where: { id: verified.id, deletedAt: null },
        include: ARTICLE_DETAIL_INCLUDE,
      }),
      this.getSettings(),
    ]);
    if (!article) throw new NotFoundException('Preview article not found');
    return {
      kind: 'article' as const,
      status: article.status,
      article: { ...this.mapArticleDetail(article, settings, null), relatedArticles: [] },
    };
  }

  @Get('editorial-board')
  async getEditorialBoard() {
    const base = this.getApiBaseUrl();
    const members = await this.prisma.editorialBoardMember.findMany({
      where: PUBLIC_BOARD_MEMBER_WHERE,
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
        journalId: null,
        scope: 'MAIN_WEBSITE',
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
      where: { slug, journalId: null, scope: { in: ['MAIN_WEBSITE', 'JOURNAL_TEMPLATE'] }, isPublished: true },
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
        AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gte: now } }] }, ON_PUBLIC_JOURNAL_OR_PLATFORM],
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

    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    // The website shows article PDFs in a frame from its own domain. These files are public, so that is safe.
    res.removeHeader('X-Frame-Options');
    return streamStoredFile(this.storage, res, file, {
      fileName: file.originalName,
      disposition: download === '1' ? 'attachment' : 'inline',
      cacheControl: 'public, max-age=3600',
    });
  }

  @Get('sitemap-data')
  async getSitemapData() {
    const [issues, articles, pages, blogs, specialIssues, journals, templates, journalPages] = await Promise.all([
      this.prisma.issue.findMany({ where: PUBLIC_ISSUE_WHERE, select: { slug: true, updatedAt: true } }),
      this.prisma.article.findMany({ where: PUBLIC_ARTICLE_WHERE, select: { slug: true, updatedAt: true } }),
      this.prisma.journalPage.findMany({
        where: { journalId: null, scope: 'MAIN_WEBSITE', isPublished: true, showInSitemap: true },
        select: { slug: true, updatedAt: true },
      }),
      this.prisma.blogPost.findMany({ where: { isPublished: true }, select: { slug: true, updatedAt: true } }),
      this.prisma.specialIssue.findMany({
        where: { status: { in: ['PUBLISHED', 'CLOSED'] }, deletedAt: null, journal: PUBLIC_JOURNAL_WHERE },
        select: { slug: true, updatedAt: true },
      }),
      this.prisma.journal.findMany({
        where: PUBLIC_JOURNAL_WHERE,
        orderBy: { displayOrder: 'asc' },
        select: { id: true, slug: true, updatedAt: true },
      }),
      this.prisma.journalPage.findMany({
        where: { journalId: null, scope: 'JOURNAL_TEMPLATE', isPublished: true, showInSitemap: true },
        select: { slug: true, updatedAt: true, isCustom: true },
      }),
      this.prisma.journalPage.findMany({
        where: { scope: 'JOURNAL', journal: PUBLIC_JOURNAL_WHERE },
        select: { journalId: true, slug: true, updatedAt: true, isPublished: true, showInSitemap: true, isCustom: true },
      }),
    ]);

    // One response covers every journal, so the website never has to call the API once per journal.
    return {
      issues,
      articles,
      pages,
      blogs,
      specialIssues,
      journals: journals.map((journal) => {
        const prefix = `${journal.slug}__`;
        const own = journalPages
          .filter((page) => page.journalId === journal.id)
          .map((page) => ({ ...page, slug: page.slug.startsWith(prefix) ? page.slug.slice(prefix.length) : page.slug }));
        const ownSlugs = new Set(own.map((page) => page.slug));
        // A journal's own page replaces the shared template, and an unpublished one hides it.
        const inherited = templates.filter((template) => !ownSlugs.has(template.slug));
        const overrides = own.filter((page) => page.isPublished && page.showInSitemap);
        return {
          slug: journal.slug,
          updatedAt: journal.updatedAt,
          pages: [...inherited, ...overrides].map((page) => ({
            slug: page.slug,
            updatedAt: page.updatedAt,
            isCustom: page.isCustom,
          })),
        };
      }),
    };
  }

  @Get('rss-data')
  async getRssData() {
    const articles = await this.prisma.article.findMany({
      where: { ...PUBLIC_ARTICLE_WHERE, status: 'PUBLISHED' },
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
