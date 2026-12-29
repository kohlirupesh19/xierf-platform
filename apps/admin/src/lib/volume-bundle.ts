import { ApiError } from './api';

/** An item that stops a whole volume from being submitted or approved. */
export interface BlockingItem {
  type: 'VOLUME' | 'ISSUE' | 'ARTICLE';
  id: string;
  title: string;
}

export interface VolumeApproval {
  approvedItems: number;
  approvedIssues: number;
  approvedArticles: number;
  alreadyApproved: number;
}

export interface VolumeSubmission {
  submittedItems: number;
  submittedIssues: number;
  submittedArticles: number;
  alreadyApproved: number;
}

function isBlockingItem(value: unknown): value is BlockingItem {
  if (typeof value !== 'object' || value === null) return false;
  const { type, id, title } = value as Record<string, unknown>;
  return ['VOLUME', 'ISSUE', 'ARTICLE'].includes(type as string) && typeof id === 'string' && typeof title === 'string';
}

export function blockingItems(error: unknown): BlockingItem[] {
  if (!(error instanceof ApiError)) return [];
  return ((error.errors ?? []) as unknown[]).filter(isBlockingItem);
}

const alreadyApprovedNote = (count: number) => (count > 0 ? ` ${count} item(s) were already approved.` : '');

export function describeApproval(volume: string, result: VolumeApproval): string {
  if (result.approvedItems === 0) return `Everything in ${volume} is already approved.`;
  return `Approved ${volume} with ${result.approvedIssues} issue(s) and ${result.approvedArticles} article(s).${alreadyApprovedNote(result.alreadyApproved)}`;
}

export function describeSubmission(volume: string, result: VolumeSubmission): string {
  if (result.submittedItems === 0) return `Everything in ${volume} is already approved.`;
  return `${volume} sent for Super Admin approval with ${result.submittedIssues} issue(s) and ${result.submittedArticles} article(s).${alreadyApprovedNote(result.alreadyApproved)}`;
}
