import { ConflictException } from '@nestjs/common';
import type { ReviewResourceType } from '@prisma/client';
import type { Snapshot } from './resource-snapshots';


/** Fields the publishing workflow itself changes, so a difference is not an editorial edit. */
const WORKFLOW_FIELDS = new Set(['status', 'editorialStatus', 'issueCount']);
const PLACEMENT_FIELDS: Partial<Record<ReviewResourceType, Set<string>>> = {
  // Placement is approved through the issue, whose snapshot lists its articles.
  ARTICLE: new Set(['volumeNumber', 'issueNumber', 'publicationYear']),
  // Issues and articles in a volume each need their own approval.
  VOLUME: new Set(['articleCount']),
};

const STATUS_FIELDS = new Set(['status', 'editorialStatus']);

function differs(before: Snapshot, after: Snapshot, field: string): boolean {
  return JSON.stringify(before[field] ?? null) !== JSON.stringify(after[field] ?? null);
}

/**
 * Lists substantive fields that differ between the approved snapshot and the live record.
 * Only fields present in the approved snapshot are compared, so approvals that predate a
 * newly added snapshot field stay valid.
 */
export function substantiveChanges(
  resourceType: ReviewResourceType,
  approved: Snapshot,
  live: Snapshot,
): string[] {
  const placement = PLACEMENT_FIELDS[resourceType];
  return Object.keys(live).filter((field) => {
    if (!(field in approved) || WORKFLOW_FIELDS.has(field) || placement?.has(field)) return false;
    // Publishing fills in a missing date; that is not an edit.
    if (field === 'publicationDate' && approved[field] == null) return false;
    return differs(approved, live, field);
  });
}

/**
 * True when a sent-back record was edited since the version the publisher looked at. Unlike an approval, any
 * edit counts here, such as filling in a missing date or adding an article, because it may be the correction.
 */
export function wasEditedSince(sentBack: Snapshot, live: Snapshot): boolean {
  return Object.keys(live).some(
    (field) => field in sentBack && !STATUS_FIELDS.has(field) && differs(sentBack, live, field),
  );
}

function comparable(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return JSON.stringify(value ?? null);
}

function isSameValue(current: unknown, next: unknown): boolean {
  if (current instanceof Date && typeof next === 'string') {
    return current.getTime() === new Date(next).getTime();
  }
  return comparable(current) === comparable(next);
}

/**
 * Approval is checked against saved content, so the request that makes a record public must not also
 * change that content; otherwise unreviewed text would go live under an earlier approval.
 */
export function assertPublishOnly(existing: object, patch: Record<string, unknown>): void {
  const current = existing as Record<string, unknown>;
  const edited = Object.keys(patch).filter(
    (field) => field !== 'status' && patch[field] !== undefined && !isSameValue(current[field], patch[field]),
  );
  if (edited.length > 0) {
    throw new ConflictException(
      `Save your edits (${edited.join(', ')}) first, then publish once they are approved.`,
    );
  }
}
