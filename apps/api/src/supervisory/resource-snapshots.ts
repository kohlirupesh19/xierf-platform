import type { Prisma } from '@prisma/client';
import { sha256Hex } from '../common/security';

/**
 * Builds the snapshots of volumes, issues and articles that approvals are stored with.
 * Stored snapshots are compared with new ones before publishing, so changing a field, its format or the order of
 * a selection below makes existing approvals stale. `resource-snapshots.test.ts` pins the result.
 */
export type Snapshot = Record<string, unknown>;

export interface DescribedResource {
  title: string;
  snapshot: Snapshot;
}

export const VOLUME_SNAPSHOT_INCLUDE = {
  _count: { select: { issues: true, articles: true } },
} satisfies Prisma.VolumeInclude;

export const ISSUE_SNAPSHOT_INCLUDE = {
  volume: { select: { volumeNumber: true, publicationYear: true } },
  _count: { select: { issueArticles: true } },
  issueArticles: {
    orderBy: { displayOrder: 'asc' },
    select: {
      article: {
        select: {
          id: true,
          title: true,
          abstract: true,
          keywords: true,
          doi: true,
          articleAuthors: {
            orderBy: { authorOrder: 'asc' },
            select: { author: { select: { fullName: true } } },
          },
          articleFiles: {
            where: { isCurrent: true },
            orderBy: [{ role: 'asc' }, { version: 'asc' }],
            select: { mediaFileId: true },
          },
        },
      },
    },
  },
} satisfies Prisma.IssueInclude;

export const ARTICLE_SNAPSHOT_INCLUDE = {
  volume: { select: { volumeNumber: true } },
  primaryIssue: { select: { issueNumber: true, title: true } },
  articleAuthors: {
    orderBy: { authorOrder: 'asc' },
    include: { author: { select: { fullName: true, affiliation: true, country: true } } },
  },
  articleFiles: {
    where: { isCurrent: true },
    orderBy: [{ role: 'asc' }, { version: 'asc' }],
    select: { role: true, label: true, version: true, mediaFileId: true },
  },
  references: { orderBy: { order: 'asc' }, select: { citationText: true } },
} satisfies Prisma.ArticleInclude;

type VolumeRow = Prisma.VolumeGetPayload<{ include: typeof VOLUME_SNAPSHOT_INCLUDE }>;
type IssueRow = Prisma.IssueGetPayload<{ include: typeof ISSUE_SNAPSHOT_INCLUDE }>;
type ArticleRow = Prisma.ArticleGetPayload<{ include: typeof ARTICLE_SNAPSHOT_INCLUDE }>;

export function describeVolume(v: VolumeRow): DescribedResource {
  return {
    title: v.title ? `Volume ${v.volumeNumber}: ${v.title}` : `Volume ${v.volumeNumber} (${v.publicationYear})`,
    snapshot: {
      volumeNumber: v.volumeNumber,
      publicationYear: v.publicationYear,
      title: v.title,
      description: v.description,
      status: v.status,
      startDate: v.startDate?.toISOString() ?? null,
      endDate: v.endDate?.toISOString() ?? null,
      coverImageId: v.coverImageId,
      issueCount: v._count.issues,
      articleCount: v._count.articles,
    },
  };
}

export function describeIssue(i: IssueRow): DescribedResource {
  return {
    title: `Vol. ${i.volume.volumeNumber}, No. ${i.issueNumber}: ${i.title}`,
    snapshot: {
      issueNumber: i.issueNumber,
      volumeNumber: i.volume.volumeNumber,
      title: i.title,
      slug: i.slug,
      publicationYear: i.publicationYear,
      publicationDate: i.publicationDate?.toISOString() ?? null,
      description: i.description,
      editorialNote: i.editorialNote,
      isSpecialIssue: i.isSpecialIssue,
      issueDoi: i.issueDoi,
      status: i.status,
      coverImageId: i.coverImageId,
      articleCount: i._count.issueArticles,
      // The fingerprint ties the approval to each article's reviewed content.
      articles: i.issueArticles.map(
        ({ article }) => `${article.title} [${sha256Hex(JSON.stringify(article)).slice(0, 12)}]`,
      ),
    },
  };
}

export function describeArticle(a: ArticleRow): DescribedResource {
  return {
    title: a.title,
    snapshot: {
      title: a.title,
      subtitle: a.subtitle,
      articleType: a.articleType,
      abstract: a.abstract,
      keywords: a.keywords,
      doi: a.doi,
      pageRange: a.pageRange,
      publicationYear: a.publicationYear,
      publicationDate: a.publicationDate?.toISOString() ?? null,
      status: a.status,
      editorialStatus: a.editorialStatus,
      volumeNumber: a.volume?.volumeNumber ?? null,
      issueNumber: a.primaryIssue?.issueNumber ?? null,
      authors: a.articleAuthors.map(
        (aa) => `${aa.author.fullName}${aa.author.affiliation ? ` (${aa.author.affiliation})` : ''}`,
      ),
      files: a.articleFiles.map((f) => `${f.role} v${f.version}`),
      fileIds: a.articleFiles.map((f) => `${f.role}:${f.mediaFileId}`),
      authorAffiliations: a.articleAuthors.map((aa) => aa.affiliationSnap),
      references: a.references.map((r) => r.citationText),
      slug: a.slug,
      subjectCategory: a.subjectCategory,
      license: a.license,
      copyrightStatement: a.copyrightStatement,
      fundingStatement: a.fundingStatement,
      conflictOfInterest: a.conflictOfInterest,
      acknowledgements: a.acknowledgements,
      authorContributions: a.authorContributions,
      dataAvailability: a.dataAvailability,
      ethicsStatement: a.ethicsStatement,
      aiDisclosure: a.aiDisclosure,
    },
  };
}
