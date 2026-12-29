import { randomBytes } from 'node:crypto';
import type { Prisma, ReviewRequestStatus, ReviewResourceType } from '@prisma/client';
import type { RequestAdminContext } from '../common/decorators';

/** Reviews in these states say nothing about whether the live record is approved. */
export const INACTIVE_REVIEW_STATUSES: ReviewRequestStatus[] = ['DRAFT', 'WITHDRAWN', 'SUPERSEDED'];

export const CONCURRENT_UPDATE_MESSAGE =
  'This review was updated by someone else. Reload it and check the latest version before continuing.';

export const LIVE_REVIEW_SUMMARY = 'Live content reviewed on the publication review screen.';

export const DAY_MS = 86_400_000;

export function computeChangedFields(
  prev: Record<string, unknown> | null,
  next: Record<string, unknown>,
): string[] {
  if (!prev) return Object.keys(next);
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
  const changed: string[] = [];
  for (const k of keys) {
    if (['updatedAt', 'createdAt', 'archivedAt'].includes(k)) continue;
    if (JSON.stringify(prev[k] ?? null) !== JSON.stringify(next[k] ?? null)) {
      changed.push(k);
    }
  }
  return changed;
}

export function makeReferenceCode(resourceType: ReviewResourceType): string {
  const year = new Date().getUTCFullYear();
  const short = resourceType.slice(0, 3).toUpperCase();
  const rand = randomBytes(4).toString('hex').toUpperCase();
  const ts = String(Date.now()).slice(-4);
  return `REV-${year}-${short}-${ts}${rand}`;
}

export interface ActivityInput {
  journalId?: string | null;
  actor?: RequestAdminContext | null;
  resourceType: ReviewResourceType;
  resourceId?: string | null;
  resourceTitle?: string | null;
  reviewRequestId?: string | null;
  action: string;
  summary: string;
  metadata?: Record<string, unknown>;
}

export function toActivityRow(input: ActivityInput): Prisma.ResourceActivityEventCreateManyInput {
  return {
    journalId: input.journalId ?? null,
    actorId: input.actor?.id ?? null,
    actorEmail: input.actor?.email ?? null,
    actorRole: input.actor?.roles?.[0] ?? null,
    resourceType: input.resourceType,
    resourceId: input.resourceId ?? null,
    resourceTitle: input.resourceTitle ?? null,
    reviewRequestId: input.reviewRequestId ?? null,
    action: input.action,
    summary: input.summary,
    metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
  };
}
