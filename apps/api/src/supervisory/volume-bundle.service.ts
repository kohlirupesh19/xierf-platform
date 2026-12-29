import { randomUUID } from 'node:crypto';
import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma, ReviewRequestStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.module';
import type { RequestAdminContext } from '../common/decorators';
import { JOURNAL_SCOPES, assertJournalScope } from '../common/journal-scope';
import { PrismaService } from '../prisma/prisma.module';
import {
  CONCURRENT_UPDATE_MESSAGE,
  DAY_MS,
  LIVE_REVIEW_SUMMARY,
  computeChangedFields,
  makeReferenceCode,
  toActivityRow,
} from './review-rules';
import { SupervisoryService } from './supervisory.service';
import {
  BUNDLE_TYPES,
  groupBy,
  isApprovedAndUnchanged,
  isSentBack,
  isSentBackAndUnchanged,
  loadBundle,
  type Bundle,
  type BundleItem,
  type BundleReview,
  type BundleType,
} from './volume-bundle-items';

/** Prisma allows 5 seconds by default. A second request for the same volume also waits for the first one. */
const TRANSACTION_LIMITS = { maxWait: 10_000, timeout: 30_000 };

interface VolumeTarget {
  id: string;
  volumeNumber: number;
  publicationYear: number;
  journalId: string;
  journalAcronym: string;
}

/** One new review version to store: the next version of `previous`, or the first one of a new review. */
interface ReviewEntry {
  item: BundleItem;
  reviewId: string;
  referenceCode: string;
  versionNumber: number;
  previous: BundleReview | null;
}

function toEntry(item: BundleItem, previous: BundleReview | null): ReviewEntry {
  return {
    item,
    previous,
    reviewId: previous?.id ?? randomUUID(),
    referenceCode: previous?.referenceCode ?? makeReferenceCode(item.type),
    versionNumber: (previous?.currentVersion ?? 0) + 1,
  };
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function countType(entries: ReviewEntry[], type: BundleType): number {
  return entries.filter(({ item }) => item.type === type).length;
}

/** Stops the request when there are blocking items, and lists them for the screen. */
function assertNoneBlocking(items: BundleItem[], message: string): void {
  if (items.length === 0) return;
  throw new ConflictException({
    message,
    errors: items.map(({ type, id, title }) => ({ type, id, title })),
  });
}

/** Submits or approves a volume with all its issues and articles, completely or not at all. */
@Injectable()
export class VolumeBundleService {
  private readonly logger = new Logger(VolumeBundleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly supervisory: SupervisoryService,
  ) {}

  async submit(actor: RequestAdminContext, volumeId: string, changeSummary?: string | null) {
    const volume = await this.findVolume(volumeId);
    assertJournalScope(actor, volume.journalId, JOURNAL_SCOPES.SUPERVISORY_SUBMIT);
    const bundle = await this.loadOwnBundle(volume);
    assertNoneBlocking(
      bundle.items.filter(isSentBackAndUnchanged),
      'Nothing was submitted, because some items were sent back for changes and have not been edited since. Correct them or resubmit them one by one, then submit the volume again.',
    );

    const entries = bundle.items
      .filter((item) => !isApprovedAndUnchanged(item))
      .map((item) => {
        // An approval that went stale stays in the history; the edited version gets a review of its own.
        const isClosed = item.review?.status === 'APPROVED' || item.review?.status === 'REJECTED';
        return toEntry(item, isClosed ? null : item.review);
      });
    const summary =
      changeSummary?.trim() ||
      `Volume ${volume.volumeNumber} (${volume.publicationYear}) submitted with issues and articles for approval.`;
    if (entries.length > 0) {
      await this.storeSubmission(actor, volume, bundle, entries, summary);
      await this.notify(() => this.notifyPublisher(volume, bundle, entries, summary));
    }
    return {
      volumeReviewId: this.volumeReview(bundle, entries).reviewId,
      submittedItems: entries.length,
      submittedIssues: countType(entries, 'ISSUE'),
      submittedArticles: countType(entries, 'ARTICLE'),
      alreadyApproved: bundle.items.length - entries.length,
    };
  }

  async approve(actor: RequestAdminContext, volumeId: string, note?: string | null, ipAddress?: string | null) {
    if (!actor.roles.includes('SUPER_ADMIN')) {
      throw new ForbiddenException('Only Super Administrators can approve a volume.');
    }
    const volume = await this.findVolume(volumeId);
    const bundle = await this.loadOwnBundle(volume);
    assertNoneBlocking(
      bundle.items.filter(isSentBack),
      'Nothing was approved, because some items were sent back for changes and the editor has not submitted them again.',
    );

    const entries = bundle.items
      .filter((item) => !isApprovedAndUnchanged(item))
      .map((item) => toEntry(item, item.review?.status === 'REJECTED' ? null : item.review));
    const reason =
      note?.trim() || `Approved Volume ${volume.volumeNumber} with all issues & articles for publishing.`;
    if (entries.length > 0) {
      await this.storeApproval(actor, volume, bundle, entries, reason, ipAddress ?? null);
      await this.notify(() => this.notifyEditors(actor, volume, bundle, entries, reason));
    }
    return {
      approved: true,
      approvedItems: entries.length,
      approvedIssues: countType(entries, 'ISSUE'),
      approvedArticles: countType(entries, 'ARTICLE'),
      alreadyApproved: bundle.items.length - entries.length,
    };
  }

  private async findVolume(id: string): Promise<VolumeTarget> {
    const volume = await this.prisma.volume.findUnique({
      where: { id },
      select: {
        id: true,
        volumeNumber: true,
        publicationYear: true,
        journal: { select: { id: true, acronym: true } },
      },
    });
    if (!volume?.journal) throw new NotFoundException('Volume not found.');
    const { journal, ...rest } = volume;
    return { ...rest, journalId: journal.id, journalAcronym: journal.acronym };
  }

  private async loadOwnBundle(volume: VolumeTarget): Promise<Bundle> {
    const bundle = await loadBundle(this.prisma, volume.id);
    assertNoneBlocking(
      bundle.items.filter((item) => item.journalId !== volume.journalId),
      'Nothing was changed, because some items do not belong to the journal of this volume. Remove them from the volume first.',
    );
    return bundle;
  }

  private async storeSubmission(
    actor: RequestAdminContext,
    volume: VolumeTarget,
    bundle: Bundle,
    entries: ReviewEntry[],
    summary: string,
  ): Promise<void> {
    const policies = new Map(
      await Promise.all(
        BUNDLE_TYPES.map(
          async (type) => [type, await this.supervisory.getEffectivePolicy(volume.journalId, type)] as const,
        ),
      ),
    );
    const now = new Date();
    const submission = (type: BundleType) => {
      const policy = policies.get(type);
      return {
        submittedById: actor.id,
        submittedAt: now,
        reviewMode: policy?.reviewMode,
        deadline: policy ? new Date(now.getTime() + policy.defaultDeadlineDays * DAY_MS) : null,
      };
    };
    const isResubmission = ({ previous }: ReviewEntry) => previous?.status === 'CHANGES_REQUESTED';
    const statusOf = (entry: ReviewEntry): ReviewRequestStatus =>
      isResubmission(entry) ? 'RESUBMITTED' : 'PENDING_REVIEW';

    await this.prisma.$transaction(async (tx) => {
      await this.lockUnchanged(tx, volume, bundle);
      // At most one update for each type and next status, however many items there are.
      const groups = groupBy(entries, (entry) => `${entry.item.type}:${statusOf(entry)}`);
      for (const group of groups.values()) {
        const [first] = group;
        await this.advanceReviews(tx, group, { ...submission(first.item.type), status: statusOf(first) });
      }
      await this.createReviews(tx, volume, entries, ({ item }) => submission(item.type));
      await tx.reviewRequestVersion.createMany({
        data: entries.map((entry) => ({
          reviewRequestId: entry.reviewId,
          versionNumber: entry.versionNumber,
          snapshotJson: entry.item.snapshot as Prisma.InputJsonValue,
          previousSnapshotJson: (entry.item.baseline as Prisma.InputJsonValue | null) ?? undefined,
          changedFields: computeChangedFields(entry.item.baseline, entry.item.snapshot),
          changeSummary:
            entry.item.type === 'VOLUME' ? summary : `Submitted as part of Volume ${volume.volumeNumber}.`,
          submittedById: actor.id,
        })),
      });
      await this.logActivity(tx, actor, volume, entries, (entry) =>
        isResubmission(entry)
          ? {
              action: 'review.resubmitted',
              summary: `Resubmitted ${entry.item.title} (${entry.referenceCode}, v${entry.versionNumber})`,
            }
          : {
              action: 'review.submitted',
              summary: `Submitted ${entry.item.title} for publisher review (${entry.referenceCode})`,
            },
      );
    }, TRANSACTION_LIMITS);
  }

  private async storeApproval(
    actor: RequestAdminContext,
    volume: VolumeTarget,
    bundle: Bundle,
    entries: ReviewEntry[],
    reason: string,
    ipAddress: string | null,
  ): Promise<void> {
    const approval = {
      status: 'APPROVED' as const,
      assignedSupervisorId: actor.id,
      currentDecision: 'APPROVE',
      decisionReason: reason,
      decidedAt: new Date(),
    };
    await this.prisma.$transaction(async (tx) => {
      await this.lockUnchanged(tx, volume, bundle);
      await this.advanceReviews(tx, entries, approval);
      await this.createReviews(tx, volume, entries, () => ({ ...approval, submittedById: actor.id }));
      await tx.reviewRequestVersion.createMany({
        data: entries.map((entry) => ({
          reviewRequestId: entry.reviewId,
          versionNumber: entry.versionNumber,
          snapshotJson: entry.item.snapshot as Prisma.InputJsonValue,
          changedFields: [],
          changeSummary: LIVE_REVIEW_SUMMARY,
          submittedById: actor.id,
          isApprovedSnapshot: true,
        })),
      });
      await tx.reviewDecision.createMany({
        data: entries.map((entry) => ({
          reviewRequestId: entry.reviewId,
          versionNumber: entry.versionNumber,
          decidedById: actor.id,
          decision: 'APPROVE',
          summary: reason,
          deadline: entry.previous?.deadline ?? null,
        })),
      });
      await this.audit.logManyInTransaction(
        tx,
        entries.map((entry) => ({
          actorId: actor.id,
          actorEmail: actor.email,
          action: 'supervisory.decision.approve',
          resourceType: 'review_request',
          resourceId: entry.reviewId,
          ipAddress,
          metadata: {
            referenceCode: entry.referenceCode,
            journalAcronym: volume.journalAcronym,
            resourceType: entry.item.type,
            version: entry.versionNumber,
          },
        })),
      );
      await this.logActivity(tx, actor, volume, entries, (entry) => ({
        action: 'review.approve',
        summary: `Accepted changes on ${entry.item.title} (${entry.referenceCode})`,
      }));
    }, TRANSACTION_LIMITS);
  }

  /**
   * Makes requests for the same volume take turns, and stops if, after the items were read, a review was opened
   * or an approval this request relies on was withdrawn. `advanceReviews` checks the reviews that are updated.
   */
  private async lockUnchanged(tx: Prisma.TransactionClient, volume: VolumeTarget, bundle: Bundle): Promise<void> {
    await tx.$queryRaw`SELECT id FROM volumes WHERE id = ${volume.id}::uuid FOR NO KEY UPDATE`;
    const opened = await tx.reviewRequest.count({
      where: {
        resourceType: { in: [...BUNDLE_TYPES] },
        resourceId: { in: bundle.items.map(({ id }) => id) },
        id: { notIn: bundle.knownReviewIds },
      },
    });
    const reliedOn = bundle.items.filter(isApprovedAndUnchanged).flatMap(({ review }) => review?.id ?? []);
    const stillApproved = await tx.reviewRequest.count({ where: { id: { in: reliedOn }, status: 'APPROVED' } });
    if (opened > 0 || stillApproved !== reliedOn.length) throw new ConflictException(CONCURRENT_UPDATE_MESSAGE);
  }

  /** Moves existing reviews to their next version, unless somebody else changed one of them in the meantime. */
  private async advanceReviews(
    tx: Prisma.TransactionClient,
    entries: ReviewEntry[],
    data: Prisma.ReviewRequestUncheckedUpdateManyInput,
  ): Promise<void> {
    const reviews = entries.flatMap(({ previous }) => previous ?? []);
    if (reviews.length === 0) return;
    const seenStates = groupBy(reviews, ({ status, currentVersion }) => `${status}:${currentVersion}`);
    const { count } = await tx.reviewRequest.updateMany({
      where: {
        OR: [...seenStates.values()].map((group) => ({
          id: { in: group.map(({ id }) => id) },
          status: group[0].status,
          currentVersion: group[0].currentVersion,
        })),
      },
      data: { ...data, currentVersion: { increment: 1 } },
    });
    if (count !== reviews.length) throw new ConflictException(CONCURRENT_UPDATE_MESSAGE);

    const renamed = entries.filter(({ item, previous }) => previous && previous.resourceTitle !== item.title);
    if (renamed.length === 0) return;
    await tx.$executeRaw`
      UPDATE review_requests AS review SET resource_title = renamed.title
      FROM unnest(${renamed.map(({ reviewId }) => reviewId)}::uuid[], ${renamed.map(({ item }) => item.title)}::text[])
        AS renamed(id, title)
      WHERE review.id = renamed.id`;
  }

  private async createReviews(
    tx: Prisma.TransactionClient,
    volume: VolumeTarget,
    entries: ReviewEntry[],
    details: (entry: ReviewEntry) => Partial<Prisma.ReviewRequestCreateManyInput>,
  ): Promise<void> {
    const created = entries.filter(({ previous }) => previous === null);
    if (created.length === 0) return;
    await tx.reviewRequest.updateMany({
      where: {
        resourceType: { in: [...BUNDLE_TYPES] },
        resourceId: { in: created.map(({ item }) => item.id) },
        status: 'APPROVED',
      },
      data: { status: 'SUPERSEDED' },
    });
    await tx.reviewRequest.createMany({
      data: created.map((entry) => ({
        ...details(entry),
        id: entry.reviewId,
        referenceCode: entry.referenceCode,
        journalId: volume.journalId,
        resourceType: entry.item.type,
        resourceId: entry.item.id,
        resourceTitle: entry.item.title,
      })),
    });
  }

  private async logActivity(
    tx: Prisma.TransactionClient,
    actor: RequestAdminContext,
    volume: VolumeTarget,
    entries: ReviewEntry[],
    describe: (entry: ReviewEntry) => { action: string; summary: string },
  ): Promise<void> {
    await tx.resourceActivityEvent.createMany({
      data: entries.map((entry) =>
        toActivityRow({
          journalId: volume.journalId,
          actor,
          resourceType: entry.item.type,
          resourceId: entry.item.id,
          resourceTitle: entry.item.title,
          reviewRequestId: entry.reviewId,
          ...describe(entry),
        }),
      ),
    });
  }

  /** The volume's own review, which may already have been approved before this request. */
  private volumeReview(bundle: Bundle, entries: ReviewEntry[]): { reviewId: string; referenceCode: string } {
    const entry = entries.find(({ item }) => item.type === 'VOLUME');
    if (entry) return entry;
    const review = bundle.items.find(({ type }) => type === 'VOLUME')?.review;
    if (!review) throw new Error('A volume that needs no review must already have one.');
    return { reviewId: review.id, referenceCode: review.referenceCode };
  }

  private describeVolume(volume: VolumeTarget, entries: ReviewEntry[]): string {
    const issues = plural(countType(entries, 'ISSUE'), 'issue');
    const articles = plural(countType(entries, 'ARTICLE'), 'article');
    return `Volume ${volume.volumeNumber} (${volume.publicationYear}) with ${issues} and ${articles}`;
  }

  private async notifyPublisher(
    volume: VolumeTarget,
    bundle: Bundle,
    entries: ReviewEntry[],
    summary: string,
  ): Promise<void> {
    const review = this.volumeReview(bundle, entries);
    await this.supervisory.notifySuperAdmins({
      ...review,
      journalId: volume.journalId,
      journalName: volume.journalAcronym,
      title: `Volume Submitted for Review (${review.referenceCode})`,
      resourceTitle: this.describeVolume(volume, entries),
      linkOverride: '/platform-admin/publications',
      actionLabel: 'Volume Submitted for Publisher Review',
      summary,
      sendEmail: true,
    });
  }

  private async notifyEditors(
    actor: RequestAdminContext,
    volume: VolumeTarget,
    bundle: Bundle,
    entries: ReviewEntry[],
    reason: string,
  ): Promise<void> {
    const review = this.volumeReview(bundle, entries);
    const submitterIds = new Set(entries.flatMap(({ previous }) => previous?.submittedById ?? []));
    submitterIds.delete(actor.id);
    await this.supervisory.notifyJournalEditors({
      ...review,
      journalId: volume.journalId,
      journalName: volume.journalAcronym,
      submitterIds: [...submitterIds],
      title: `Volume Approved by Super Admin (${review.referenceCode})`,
      resourceTitle: this.describeVolume(volume, entries),
      actionLabel: 'Volume Approved by Super Admin',
      summary: reason,
      sendEmail: true,
    });
  }

  /** The decision is already stored, so a failed notification must not make the request look like it failed. */
  private async notify(send: () => Promise<void>): Promise<void> {
    try {
      await send();
    } catch (err) {
      this.logger.error(`Volume notification failed: ${(err as Error).message}`);
    }
  }
}
