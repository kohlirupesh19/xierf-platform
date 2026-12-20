import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.module';
import { Public } from '../common/decorators';
import { buildPublicMediaUrl } from '../common/media-url';

@Public()
@Controller('public')
export class MultiJournalPublicController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private mediaUrl(id?: string | null) {
    const base = this.config.get<string>('API_PUBLIC_URL') || 'http://localhost:4000';
    return buildPublicMediaUrl(base, id);
  }

  private serializeJournalSummary(j: any) {
    return {
      id: j.id,
      name: j.name,
      acronym: j.acronym,
      standardAbbreviation: j.standardAbbreviation,
      slug: j.slug,
      shortDescription: j.shortDescription,
      subjectCategories: j.subjectCategories || [],
      logoUrl: this.mediaUrl(j.logo?.id),
      coverImageUrl: this.mediaUrl(j.coverImage?.id),
      issnPrint: j.issnPrint,
      issnOnline: j.issnOnline,
      publicationFrequency: j.publicationFrequency,
      publishingModel: j.publishingModel,
      peerReviewModel: j.peerReviewModel,
      status: j.status,
      displayOrder: j.displayOrder,
      issueCount: j._count?.issues ?? 0,
      articleCount: j._count?.articles ?? 0,
    };
  }

  private serializeJournalDetail(j: any) {
    return {
      ...this.serializeJournalSummary(j),
      fullDescription: j.fullDescription,
      aims: j.aims,
      scope: j.scope,
      keywords: j.keywords || [],
      coden: j.coden,
      doiPrefix: j.doiPrefix,
      publicationLanguage: j.publicationLanguage,
      copyrightPolicy: j.copyrightPolicy,
      licenseName: j.licenseName,
      licenseUrl: j.licenseUrl,
      archivingPolicy: j.archivingPolicy,
      indexingInfo: j.indexingInfo,
      acceptedArticleTypes: j.acceptedArticleTypes || [],
      editorInChiefName: j.editorInChiefName,
      managingEditorName: j.managingEditorName,
      editorialEmail: j.editorialEmail,
      contactInfo: j.contactInfo,
      websiteUrl: j.websiteUrl,
      googleFormUrl: j.googleFormUrl,
      submissionsEnabled: j.submissionsEnabled,
      submissionInstructions: j.submissionInstructions,
      submissionNotice: j.submissionNotice,
      apcFinalized: j.apcFinalized,
      apcSubmissionFee: j.apcSubmissionFee,
      apcAmount: j.apcAmount,
      apcCurrency: j.apcCurrency,
      apcWaiverPolicy: j.apcWaiverPolicy,
      apcDiscountPolicy: j.apcDiscountPolicy,
      apcRefundPolicy: j.apcRefundPolicy,
      apcPaymentInstructions: j.apcPaymentInstructions,
      specialIssuesEnabled: j.specialIssuesEnabled,
      seoTitle: j.seoTitle,
      seoDescription: j.seoDescription,
      publishedAt: j.publishedAt?.toISOString?.() ?? null,
    };
  }

  @Get('publisher')
  async getPublisher() {
    const now = new Date();
    const [pub, publicJournals, publishedIssues, publishedArticles, activeCalls] = await Promise.all([
      this.prisma.publisher.findUnique({
        where: { id: 'default' },
        include: { logo: { select: { id: true, storageKey: true } } },
      }),
      this.prisma.journal.count({ where: { status: 'ACTIVE', isPublic: true, deletedAt: null } }),
      this.prisma.issue.count({ where: { status: 'PUBLISHED' } }),
      this.prisma.article.count({ where: { status: 'PUBLISHED', deletedAt: null } }),
      this.prisma.callForPapers.count({
        where: {
          status: 'PUBLISHED',
          deletedAt: null,
          OR: [{ submissionDeadline: null }, { submissionDeadline: { gte: now } }],
        },
      }),
    ]);

    if (!pub) throw new NotFoundException('Publisher not configured');
    return {
      id: pub.id,
      name: pub.name,
      shortName: pub.shortName,
      tagline: pub.tagline,
      description: pub.description,
      logoUrl: this.mediaUrl(pub.logo?.id),
      address: pub.address,
      generalEmail: pub.generalEmail,
      technicalEmail: pub.technicalEmail,
      phone: pub.phone,
      websiteUrl: pub.websiteUrl,
      socialLinks: (pub.socialLinks as Record<string, string>) || {},
      footerDescription: pub.footerDescription,
      defaultLanguage: pub.defaultLanguage,
      defaultTimezone: pub.defaultTimezone,
      seoDefaultTitle: pub.seoDefaultTitle,
      seoDefaultDescription: pub.seoDefaultDescription,
      stats: { publicJournals, publishedIssues, publishedArticles, activeCalls },
    };
  }

  @Get('journals')
  async listJournals(
    @Query('q') q?: string,
    @Query('discipline') discipline?: string,
    @Query('publishingModel') publishingModel?: string,
    @Query('frequency') frequency?: string,
    @Query('sort') sort?: string,
    @Query('page') pageRaw?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const page = Math.max(1, Number.parseInt(pageRaw || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(limitRaw || '24', 10) || 24));
    const where: Record<string, unknown> = {
      status: 'ACTIVE',
      isPublic: true,
      deletedAt: null,
    };
    if (q?.trim()) {
      const term = q.trim();
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { acronym: { contains: term, mode: 'insensitive' } },
        { standardAbbreviation: { contains: term, mode: 'insensitive' } },
        { shortDescription: { contains: term, mode: 'insensitive' } },
      ];
    }
    if (discipline?.trim()) where.subjectCategories = { has: discipline.trim() };
    if (publishingModel?.trim()) where.publishingModel = publishingModel.trim();
    if (frequency?.trim()) where.publicationFrequency = frequency.trim();

    const orderBy =
      sort === 'newest'
        ? [{ publishedAt: 'desc' as const }, { createdAt: 'desc' as const }]
        : sort === 'name'
          ? [{ name: 'asc' as const }]
          : [{ displayOrder: 'asc' as const }, { name: 'asc' as const }];

    const [total, rows, allPublic] = await Promise.all([
      this.prisma.journal.count({ where }),
      this.prisma.journal.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include: {
          logo: { select: { id: true, storageKey: true } },
          coverImage: { select: { id: true, storageKey: true } },
          _count: {
            select: {
              issues: { where: { status: 'PUBLISHED' } },
              articles: { where: { status: 'PUBLISHED', deletedAt: null } },
            },
          },
        },
      }),
      this.prisma.journal.findMany({
        where: { status: 'ACTIVE', isPublic: true, deletedAt: null },
        select: { subjectCategories: true, publishingModel: true, publicationFrequency: true },
      }),
    ]);

    const disciplines = Array.from(new Set(allPublic.flatMap((x) => x.subjectCategories))).sort();
    const publishingModels = Array.from(new Set(allPublic.map((x) => x.publishingModel).filter(Boolean))).sort();
    const frequencies = Array.from(new Set(allPublic.map((x) => x.publicationFrequency).filter(Boolean))).sort();

    return {
      data: rows.map((r) => this.serializeJournalSummary(r)),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        facets: { disciplines, publishingModels, frequencies },
      },
    };
  }

  @Get('journals/:slug')
  async getJournal(@Param('slug') slug: string) {
    const j = await this.prisma.journal.findFirst({
      where: { slug, status: 'ACTIVE', isPublic: true, deletedAt: null },
      include: {
        logo: { select: { id: true, storageKey: true } },
        coverImage: { select: { id: true, storageKey: true } },
        _count: {
          select: {
            issues: { where: { status: 'PUBLISHED' } },
            articles: { where: { status: 'PUBLISHED', deletedAt: null } },
          },
        },
      },
    });
    if (!j) throw new NotFoundException('Journal not found');
    return this.serializeJournalDetail(j);
  }

  @Get('journals/:slug/issues')
  async getJournalIssues(@Param('slug') slug: string) {
    const j = await this.prisma.journal.findFirst({
      where: { slug, status: 'ACTIVE', isPublic: true, deletedAt: null },
      select: { id: true },
    });
    if (!j) throw new NotFoundException('Journal not found');

    const issues = await this.prisma.issue.findMany({
      where: { journalId: j.id, status: 'PUBLISHED' },
      orderBy: [{ publicationYear: 'desc' }, { publicationDate: 'desc' }, { issueNumber: 'desc' }],
      include: {
        volume: { select: { volumeNumber: true } },
        coverImage: { select: { id: true, storageKey: true } },
        _count: { select: { issueArticles: true } },
      },
    });

    return {
      data: issues.map((iss) => ({
        id: iss.id,
        slug: iss.slug,
        title: iss.title,
        volumeNumber: iss.volume.volumeNumber,
        issueNumber: iss.issueNumber,
        publicationYear: iss.publicationYear,
        publicationDate: iss.publicationDate?.toISOString() ?? null,
        description: iss.description,
        isSpecialIssue: iss.isSpecialIssue,
        coverImageUrl: this.mediaUrl(iss.coverImage?.id),
        articleCount: iss._count.issueArticles,
      })),
    };
  }

  @Get('journals/:slug/articles')
  async getJournalArticles(@Param('slug') slug: string, @Query('limit') limitRaw?: string) {
    const j = await this.prisma.journal.findFirst({
      where: { slug, status: 'ACTIVE', isPublic: true, deletedAt: null },
      select: { id: true },
    });
    if (!j) throw new NotFoundException('Journal not found');
    const limit = Math.min(50, Math.max(1, Number.parseInt(limitRaw || '20', 10) || 20));

    const rows = await this.prisma.article.findMany({
      where: { journalId: j.id, status: 'PUBLISHED', deletedAt: null },
      orderBy: [{ publicationDate: 'desc' }, { publishedAt: 'desc' }],
      take: limit,
      include: {
        volume: { select: { volumeNumber: true } },
        primaryIssue: { select: { issueNumber: true, slug: true } },
        articleAuthors: {
          orderBy: { authorOrder: 'asc' },
          include: { author: { select: { fullName: true } } },
        },
        articleFiles: {
          where: { role: 'MAIN_PDF', isCurrent: true },
          include: { mediaFile: { select: { id: true, storageKey: true } } },
        },
      },
    });

    return {
      data: rows.map((a) => ({
        id: a.id,
        title: a.title,
        slug: a.slug,
        articleType: a.articleType,
        abstract: a.abstract,
        keywords: a.keywords,
        subjectCategory: a.subjectCategory,
        status: a.status,
        volumeNumber: a.volume?.volumeNumber ?? null,
        issueNumber: a.primaryIssue?.issueNumber ?? null,
        issueSlug: a.primaryIssue?.slug ?? null,
        publicationYear: a.publicationYear,
        publicationDate: a.publicationDate?.toISOString() ?? null,
        pageRange: a.pageRange,
        doi: a.doi,
        authors: a.articleAuthors.map((aa) => ({ fullName: aa.author.fullName })),
        pdfUrl: this.mediaUrl(a.articleFiles[0]?.mediaFile?.id),
      })),
    };
  }

  @Get('journals/:slug/editorial-board')
  async getJournalBoard(@Param('slug') slug: string) {
    const j = await this.prisma.journal.findFirst({
      where: { slug, status: 'ACTIVE', isPublic: true, deletedAt: null },
      select: { id: true },
    });
    if (!j) throw new NotFoundException('Journal not found');

    const assignments = await this.prisma.journalEditorialAssignment.findMany({
      where: {
        journalId: j.id,
        isActive: true,
        isPublished: true,
        member: { isActive: true, deletedAt: null },
      },
      orderBy: [{ displayOrder: 'asc' }],
      include: {
        member: { include: { photo: { select: { id: true, storageKey: true } } } },
      },
    });

    return {
      data: assignments.map((a) => ({
        id: a.member.id,
        fullName: a.member.fullName,
        photoUrl: this.mediaUrl(a.member.photo?.id),
        academicDesignation: a.member.academicDesignation,
        department: a.member.department,
        institution: a.member.institution,
        country: a.member.country,
        biography: a.member.biography,
        researchInterests: a.member.researchInterests,
        orcidUrl: a.member.orcidUrl,
        institutionalProfileUrl: a.member.institutionalProfileUrl,
        publicEmail: a.member.publicEmail,
        role: a.role,
        displayOrder: a.displayOrder,
      })),
    };
  }

  @Get('journals/:slug/navigation')
  async getJournalNavigation(@Param('slug') slug: string) {
    const j = await this.prisma.journal.findFirst({
      where: { slug, status: 'ACTIVE', isPublic: true, deletedAt: null },
      select: { id: true, slug: true, footerConfig: true },
    });
    if (!j) throw new NotFoundException('Journal not found');

    const [rows, assignedPages] = await Promise.all([
      this.prisma.journalNavItem.findMany({
        where: { journalId: j.id, isVisible: true },
        orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.journalPage.findMany({
        where: { journalId: j.id, isPublished: true, isVisibleInNav: true, headingId: { not: null } },
        orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }],
        select: { id: true, slug: true, title: true, headingId: true, displayOrder: true, isCustom: true },
      }),
    ]);

    const prefix = `${j.slug}__`;
    const pagesByHeading = new Map<string, Array<{ id: string; label: string; baseSlug: string; displayOrder: number; isCustom: boolean }>>();
    for (const pg of assignedPages) {
      if (!pg.headingId) continue;
      const baseSlug = pg.slug.startsWith(prefix) ? pg.slug.slice(prefix.length) : pg.slug;
      const list = pagesByHeading.get(pg.headingId) ?? [];
      list.push({ id: pg.id, label: pg.title, baseSlug, displayOrder: pg.displayOrder, isCustom: pg.isCustom });
      pagesByHeading.set(pg.headingId, list);
    }

    return {
      items: rows,
      pagesByHeading: Object.fromEntries(pagesByHeading.entries()),
      footerConfig: j.footerConfig ?? null,
    };
  }

  @Get('journals/:slug/pages')
  async listJournalPages(@Param('slug') slug: string) {
    const j = await this.prisma.journal.findFirst({
      where: { slug, status: 'ACTIVE', isPublic: true, deletedAt: null },
      select: { id: true, slug: true },
    });
    if (!j) throw new NotFoundException('Journal not found');

    const [globalPages, journalRows] = await Promise.all([
      this.prisma.journalPage.findMany({
        where: { journalId: null, scope: 'JOURNAL_TEMPLATE' },
        orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }],
      }),
      this.prisma.journalPage.findMany({
        where: { journalId: j.id, scope: 'JOURNAL' },
        orderBy: [{ displayOrder: 'asc' }, { title: 'asc' }],
      }),
    ]);

    const prefix = `${j.slug}__`;
    const overrideMap = new Map<string, (typeof journalRows)[number]>();
    const customPages: Array<(typeof journalRows)[number]> = [];

    for (const row of journalRows) {
      const baseSlug = row.slug.startsWith(prefix) ? row.slug.slice(prefix.length) : row.slug;
      if (row.isCustom) {
        customPages.push(row);
      } else {
        overrideMap.set(baseSlug, row);
      }
    }

    const resolved: Array<{
      baseSlug: string;
      title: string;
      category: string;
      summary: string | null;
      displayOrder: number;
      isVisibleInNav: boolean;
      showInFooter: boolean;
      showInSitemap: boolean;
      navigationGroup: string;
      isCustom: boolean;
      sourceType: 'override' | 'custom' | 'template';
      seoTitle: string | null;
      seoDescription: string | null;
      canonicalUrl: string | null;
      updatedAt: string;
    }> = [];

    const seenSlugs = new Set<string>();

    for (const gp of globalPages) {
      const ov = overrideMap.get(gp.slug);
      overrideMap.delete(gp.slug);
      seenSlugs.add(gp.slug);
      const effective = ov ?? gp;
      // Draft override explicitly hides this page from public access
      if (!effective.isPublished) continue;

      resolved.push({
        baseSlug: gp.slug,
        title: effective.title,
        category: effective.category,
        summary: effective.summary,
        displayOrder: effective.displayOrder,
        isVisibleInNav: effective.isVisibleInNav,
        showInFooter: effective.showInFooter,
        showInSitemap: effective.showInSitemap,
        navigationGroup: effective.navigationGroup,
        isCustom: false,
        sourceType: ov ? 'override' : 'template',
        seoTitle: effective.seoTitle,
        seoDescription: effective.seoDescription,
        canonicalUrl: effective.canonicalUrl,
        updatedAt: effective.updatedAt.toISOString(),
      });
    }

    // Any remaining overrides (not matching a global template) or explicit custom pages
    for (const [baseSlug, row] of overrideMap.entries()) {
      if (seenSlugs.has(baseSlug) || !row.isPublished) continue;
      seenSlugs.add(baseSlug);
      resolved.push({
        baseSlug,
        title: row.title,
        category: row.category,
        summary: row.summary,
        displayOrder: row.displayOrder,
        isVisibleInNav: row.isVisibleInNav,
        showInFooter: row.showInFooter,
        showInSitemap: row.showInSitemap,
        navigationGroup: row.navigationGroup,
        isCustom: true,
        sourceType: 'custom',
        seoTitle: row.seoTitle,
        seoDescription: row.seoDescription,
        canonicalUrl: row.canonicalUrl,
        updatedAt: row.updatedAt.toISOString(),
      });
    }

    for (const row of customPages) {
      const baseSlug = row.slug.startsWith(prefix) ? row.slug.slice(prefix.length) : row.slug;
      if (seenSlugs.has(baseSlug) || !row.isPublished) continue;
      seenSlugs.add(baseSlug);
      resolved.push({
        baseSlug,
        title: row.title,
        category: row.category,
        summary: row.summary,
        displayOrder: row.displayOrder,
        isVisibleInNav: row.isVisibleInNav,
        showInFooter: row.showInFooter,
        showInSitemap: row.showInSitemap,
        navigationGroup: row.navigationGroup,
        isCustom: true,
        sourceType: 'custom',
        seoTitle: row.seoTitle,
        seoDescription: row.seoDescription,
        canonicalUrl: row.canonicalUrl,
        updatedAt: row.updatedAt.toISOString(),
      });
    }

    resolved.sort((a, b) => a.displayOrder - b.displayOrder || a.title.localeCompare(b.title));

    return { data: resolved };
  }

  @Get('journals/:slug/pages/:pageSlug')
  async getJournalPolicyPage(@Param('slug') slug: string, @Param('pageSlug') pageSlug: string) {
    const j = await this.prisma.journal.findFirst({
      where: { slug, status: 'ACTIVE', isPublic: true, deletedAt: null },
      select: { id: true, slug: true },
    });
    if (!j) throw new NotFoundException('Journal not found');

    // Journal-specific override or custom page first
    const journalPage = await this.prisma.journalPage.findFirst({
      where: { journalId: j.id, slug: `${j.slug}__${pageSlug}` },
    });
    if (journalPage) {
      // Explicit draft override hides the page from public access
      if (!journalPage.isPublished) throw new NotFoundException('Page not found');
      return {
        ...journalPage,
        baseSlug: pageSlug,
        sourceType: journalPage.isCustom ? 'custom' : 'override',
      };
    }

    // Fallback to published global template
    const globalPage = await this.prisma.journalPage.findFirst({
      where: { journalId: null, slug: pageSlug, isPublished: true },
    });
    if (!globalPage) throw new NotFoundException('Page not found');
    return {
      ...globalPage,
      baseSlug: globalPage.slug,
      sourceType: 'template',
    };
  }

  @Get('calls-for-papers')
  async listCalls(@Query('journal') journalSlug?: string) {
    const now = new Date();
    const rows = await this.prisma.callForPapers.findMany({
      where: {
        status: 'PUBLISHED',
        deletedAt: null,
        ...(journalSlug ? { journal: { slug: journalSlug, isPublic: true } } : {}),
        OR: [{ submissionDeadline: null }, { submissionDeadline: { gte: now } }],
      },
      orderBy: [{ submissionDeadline: 'asc' }, { publishedAt: 'desc' }],
      include: {
        journal: { select: { id: true, name: true, acronym: true, slug: true } },
      },
    });
    return {
      data: rows.map((r) => ({
        id: r.id,
        journalId: r.journalId,
        journal: r.journal,
        title: r.title,
        slug: r.slug,
        description: r.description,
        researchTopics: r.researchTopics,
        guestEditors: r.guestEditors,
        submissionDeadline: r.submissionDeadline?.toISOString() ?? null,
        submissionUrl: r.submissionUrl,
        status: r.status,
        isExpired: Boolean(r.submissionDeadline && r.submissionDeadline < now),
        publishedAt: r.publishedAt?.toISOString() ?? null,
      })),
    };
  }

  @Get('special-issues')
  async listSpecialIssues(@Query('journal') journalSlug?: string) {
    const rows = await this.prisma.specialIssue.findMany({
      where: {
        status: 'PUBLISHED',
        deletedAt: null,
        journal: { status: 'ACTIVE', isPublic: true, deletedAt: null, ...(journalSlug ? { slug: journalSlug } : {}) },
      },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      include: {
        journal: { select: { id: true, name: true, acronym: true, slug: true } },
        banner: { select: { id: true, storageKey: true } },
      },
    });
    return {
      data: rows.map((r) => ({
        id: r.id,
        journalId: r.journalId,
        journal: r.journal,
        title: r.title,
        slug: r.slug,
        guestEditors: r.guestEditors,
        description: r.description,
        aimsAndScope: r.aimsAndScope,
        keywords: r.keywords,
        submissionDeadline: r.submissionDeadline?.toISOString() ?? null,
        submissionInstructions: r.submissionInstructions,
        submissionUrl: r.submissionUrl,
        bannerUrl: this.mediaUrl(r.banner?.id),
        status: r.status,
        publishedAt: r.publishedAt?.toISOString() ?? null,
      })),
    };
  }
}
