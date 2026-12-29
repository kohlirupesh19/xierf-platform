import { ConflictException } from '@nestjs/common';
import type { ReviewResourceType } from '@prisma/client';

type Snapshot = Record<string, unknown>;

/** Fields the publishing workflow itself changes, so a difference is not an editorial edit. */
const WORKFLOW_FIELDS = new Set(['status', 'editorialStatus', 'issueCount']);
const PLACEMENT_FIELDS: Partial<Record<ReviewResourceType, Set<string>>> = {
  // Placement is approved through the issue, whose snapshot lists its articles.
  ARTICLE: new Set(['volumeNumber', 'issueNumber', 'publicationYear']),
  // Issues and articles in a volume each need their own approval.
  VOLUME: new Set(['articleCount']),
};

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
    return JSON.stringify(approved[field] ?? null) !== JSON.stringify(live[field] ?? null);
  });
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
