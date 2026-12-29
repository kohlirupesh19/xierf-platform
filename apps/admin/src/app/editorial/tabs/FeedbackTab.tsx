'use client';

import Link from 'next/link';
import type { FeedbackReviewItem } from '../types';

interface FeedbackTabProps {
  items: FeedbackReviewItem[];
  /** Board members may read and comment, but not answer a change request. */
  canSubmitChanges: boolean;
}

/** What the publisher asked to change, approved or commented on. */
export function FeedbackTab({ items, canSubmitChanges }: FeedbackTabProps) {
  return (
    <div className="space-y-4">
      <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
        Track publisher supervisory reviews, requested changes, approval decisions, and comments for this journal. Open any item to reply or inspect version differences.
      </div>
      <div className="space-y-3">
        {items.map((fb) => (
          <div key={fb.id} className="rounded-lg border border-border-hairline bg-white p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-[10px] font-bold text-gold-700">
                  {fb.referenceCode} · {fb.resourceType.replace(/_/g, ' ')} v{fb.currentVersion}
                </span>
                <h3 className="text-sm font-bold text-navy-900">{fb.resourceTitle}</h3>
              </div>
              <div className="flex items-center gap-2">
                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                  fb.status === 'APPROVED'
                    ? 'bg-emerald-100 text-emerald-800'
                    : fb.status === 'CHANGES_REQUESTED'
                      ? 'bg-orange-100 text-orange-800'
                      : fb.status === 'RESUBMITTED'
                        ? 'bg-sky-100 text-sky-900'
                        : 'bg-amber-100 text-amber-800'
                }`}>
                  {fb.status === 'CHANGES_REQUESTED'
                    ? 'ACTION NEEDED'
                    : fb.status === 'RESUBMITTED'
                      ? 'SUBMITTED'
                      : fb.status === 'APPROVED'
                        ? 'ACCEPTED'
                        : fb.status.replace(/_/g, ' ')}
                </span>
                <Link
                  href={`/editorial/reviews/${fb.id}`}
                  className={`rounded px-3 py-1.5 text-[11px] font-semibold text-white ${
                    fb.status === 'CHANGES_REQUESTED'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-navy-900 hover:bg-navy-800'
                  }`}
                >
                  {fb.status === 'CHANGES_REQUESTED' && canSubmitChanges ? 'Submit Changes' : 'Open'}
                </Link>
              </div>
            </div>
            {fb.decisionReason && (
              <p className="mt-2 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                <strong>Supervisor Note:</strong> {fb.decisionReason}
              </p>
            )}
            {fb.comments.length > 0 && (
              <div className="mt-2.5 space-y-1 border-t border-border-hairline pt-2">
                {fb.comments.map((c) => (
                  <div key={c.id} className="text-[11px] text-slate-700">
                    <strong className="text-navy-900">{c.authorName}</strong>
                    {c.fieldPath ? <span className="ml-1 rounded bg-slate-100 px-1 font-mono text-[10px]">{c.fieldPath}</span> : null}: {c.body}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        {items.length === 0 && (
          <div className="rounded-lg border border-border-hairline bg-white p-10 text-center text-xs text-ink-muted">
            No publisher supervisory reviews yet for this journal. Submit a volume, issue, or article from its management page to start review.
          </div>
        )}
      </div>
    </div>
  );
}
