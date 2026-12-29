import type { Prisma, PrismaClient, ReviewRequestStatus } from '@prisma/client';
import { substantiveChanges, wasEditedSince } from './approval-snapshot';
import {
  ARTICLE_SNAPSHOT_INCLUDE,
  ISSUE_SNAPSHOT_INCLUDE,
  VOLUME_SNAPSHOT_INCLUDE,
  describeArticle,
  describeIssue,
  describeVolume,
  type DescribedResource,
  type Snapshot,
} from './resource-snapshots';
import { INACTIVE_REVIEW_STATUSES } from './review-rules';

export const BUNDLE_TYPES = ['VOLUME', 'ISSUE', 'ARTICLE'] as const;
export type BundleType = (typeof BUNDLE_TYPES)[number];

const REVIEW_SELECT = {
  id: true,
  referenceCode: true,
  resourceId: true,
  resourceTitle: true,
  status: true,
  currentVersion: true,
  submittedById: true,
  deadline: true,
  versions: {
    orderBy: { versionNumber: 'desc' },
    select: { id: true, isApprovedSnapshot: true, createdAt: true },
  },
} satisfies Prisma.ReviewRequestSelect;
export type BundleReview = Prisma.ReviewRequestGetPayload<{ select: typeof REVIEW_SELECT }>;

interface BundleResource extends DescribedResource {
  type: BundleType;
  id: string;
  journalId: string | null;
}

/** The volume, one of its issues or one of its articles, with the review that currently counts for it. */
export interface BundleItem extends BundleResource {
  /** The same review the publishing check looks at. */
  review: BundleReview | null;
  /** What was last reviewed: the approved version, the submitted version, or else the latest earlier approval. */
  baseline: Snapshot | null;
}

export interface Bundle {
  items: BundleItem[];
  /** Every review found, to notice one that is created while the request runs. */
  knownReviewIds: string[];
}

export function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

async function loadResources(prisma: PrismaClient, volumeId: string): Promise<BundleResource[]> {
  const [volume, issues, articles] = await Promise.all([
    prisma.volume.findUniqueOrThrow({ where: { id: volumeId }, include: VOLUME_SNAPSHOT_INCLUDE }),
    prisma.issue.findMany({
      where: { volumeId },
      orderBy: { issueNumber: 'asc' },
      include: ISSUE_SNAPSHOT_INCLUDE,
    }),
    prisma.article.findMany({
      where: { deletedAt: null, OR: [{ volumeId }, { issueArticles: { some: { issue: { volumeId } } } }] },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: ARTICLE_SNAPSHOT_INCLUDE,
    }),
  ]);
  return [
    { type: 'VOLUME', id: volume.id, journalId: volume.journalId, ...describeVolume(volume) },
    ...issues.map((i) => ({ type: 'ISSUE' as const, id: i.id, journalId: i.journalId, ...describeIssue(i) })),
    ...articles.map((a) => ({ type: 'ARTICLE' as const, id: a.id, journalId: a.journalId, ...describeArticle(a) })),
  ];
}

function newestApprovedVersionId(reviews: BundleReview[]): string | null {
  const [newest] = reviews
    .flatMap((review) => review.versions.filter((version) => version.isApprovedSnapshot))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return newest?.id ?? null;
}

function baselineVersionId(review: BundleReview | null, allReviews: BundleReview[]): string | null {
  if (review?.status === 'APPROVED') return newestApprovedVersionId([review]);
  if (review && review.status !== 'REJECTED') return review.versions[0]?.id ?? null;
  return newestApprovedVersionId(allReviews);
}

/** Loads a volume with its issues, articles and reviews. The number of queries does not depend on their number. */
export async function loadBundle(prisma: PrismaClient, volumeId: string): Promise<Bundle> {
  const resources = await loadResources(prisma, volumeId);
  const reviews = await prisma.reviewRequest.findMany({
    where: { resourceType: { in: [...BUNDLE_TYPES] }, resourceId: { in: resources.map(({ id }) => id) } },
    orderBy: { createdAt: 'desc' },
    select: REVIEW_SELECT,
  });
  const reviewsByResource = groupBy(reviews, (review) => review.resourceId);

  const reviewed = resources.map((resource) => {
    const own = reviewsByResource.get(resource.id) ?? [];
    const review = own.find(({ status }) => !INACTIVE_REVIEW_STATUSES.includes(status)) ?? null;
    return { ...resource, review, baselineId: baselineVersionId(review, own) };
  });
  const baselines = await prisma.reviewRequestVersion.findMany({
    where: { id: { in: reviewed.flatMap(({ baselineId }) => baselineId ?? []) } },
    select: { id: true, snapshotJson: true },
  });
  const snapshotById = new Map(baselines.map(({ id, snapshotJson }) => [id, snapshotJson as Snapshot]));

  return {
    items: reviewed.map(({ baselineId, ...item }) => ({
      ...item,
      baseline: (baselineId && snapshotById.get(baselineId)) || null,
    })),
    knownReviewIds: reviews.map(({ id }) => id),
  };
}

const hasStatus = (item: BundleItem, status: ReviewRequestStatus) => item.review?.status === status;

/** Matches the publishing check in `hasCurrentApproval`. */
export function isApprovedAndUnchanged(item: BundleItem): boolean {
  return (
    hasStatus(item, 'APPROVED') &&
    item.baseline !== null &&
    substantiveChanges(item.type, item.baseline, item.snapshot).length === 0
  );
}

export function isSentBack(item: BundleItem): boolean {
  return hasStatus(item, 'CHANGES_REQUESTED');
}

export function isSentBackAndUnchanged(item: BundleItem): boolean {
  return isSentBack(item) && !(item.baseline && wasEditedSince(item.baseline, item.snapshot));
}
