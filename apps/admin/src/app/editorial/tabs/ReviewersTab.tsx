'use client';

import { useState } from 'react';
import { EditorialTasksPanel } from '@/components/EditorialTasksPanel';
import { apiRequest } from '@/lib/api';
import type { ReviewerPoolItem } from '../types';
import type { TabMessages } from '../useTabMessages';

export interface ReviewerInviteDraft {
  fullName: string;
  email: string;
  expertise: string;
  message: string;
}

export const EMPTY_REVIEWER_INVITE: ReviewerInviteDraft = { fullName: '', email: '', expertise: '', message: '' };

interface ReviewersTabProps {
  journalId: string;
  pool: ReviewerPoolItem[];
  poolError: string | null;
  query: string;
  onQueryChange: (query: string) => void;
  draft: ReviewerInviteDraft;
  onDraftChange: (draft: ReviewerInviteDraft) => void;
  messages: TabMessages;
  onChanged: () => Promise<void>;
}

/** The reviewer pool, invitations to it, and tasks for reviewers. */
export function ReviewersTab(props: ReviewersTabProps) {
  const { journalId, pool, poolError, query, onQueryChange, draft, onDraftChange, messages, onChanged } = props;
  const [taskTargetId, setTaskTargetId] = useState('');

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    const sent = await messages.run(async () => {
      const res = await apiRequest<{ emailSent: boolean }>('/editorial/invitations', {
        method: 'POST',
        body: JSON.stringify({
          email: draft.email.trim().toLowerCase(),
          fullName: draft.fullName.trim(),
          roleName: 'REVIEWER',
          expertise: draft.expertise.split(',').map((s) => s.trim()).filter(Boolean),
          journalId,
          message: draft.message.trim() || undefined,
        }),
      });
      return res.emailSent
        ? `Reviewer invitation sent to ${draft.fullName}.`
        : `Reviewer invitation created for ${draft.fullName} (check SMTP delivery logs).`;
    }, 'Reviewer invitation failed.');
    if (!sent) return;
    onDraftChange(EMPTY_REVIEWER_INVITE);
    await onChanged();
  }

  return (
    <div className="space-y-6">
      {/* Add / Invite Reviewer */}
      <form onSubmit={invite} className="space-y-3 rounded-lg border border-border-hairline bg-white p-4 sm:p-5">
        <h2 className="text-sm font-bold text-navy-900">Add / Invite Reviewer</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <input
            required
            placeholder="Full Name *"
            value={draft.fullName}
            onChange={(e) => onDraftChange({ ...draft, fullName: e.target.value })}
            className="rounded border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            required
            type="email"
            placeholder="Reviewer Email *"
            value={draft.email}
            onChange={(e) => onDraftChange({ ...draft, email: e.target.value })}
            className="rounded border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            placeholder="Expertise (comma-separated)"
            value={draft.expertise}
            onChange={(e) => onDraftChange({ ...draft, expertise: e.target.value })}
            className="rounded border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
        <input
          placeholder="Short welcome note (optional)"
          value={draft.message}
          onChange={(e) => onDraftChange({ ...draft, message: e.target.value })}
          className="w-full rounded border border-slate-300 px-3 py-2 text-xs"
        />
        <button type="submit" className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800">
          Send Reviewer Invitation
        </button>
      </form>

      {/* List of Reviewers */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-navy-900">List of Reviewers ({pool.length})</h2>
          <input
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search reviewers by name, institution, or expertise…"
            className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-xs sm:max-w-sm"
          />
        </div>
        {poolError && <p role="alert" className="text-xs text-red-800">{poolError}</p>}
        <div className="table-wrapper rounded-lg border border-border-hairline bg-white">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border-hairline bg-surface uppercase text-ink-muted">
                <th className="px-4 py-3 font-semibold">Reviewer</th>
                <th className="px-4 py-3 font-semibold">Institution</th>
                <th className="px-4 py-3 font-semibold">Expertise</th>
                <th className="px-4 py-3 font-semibold">Reviews</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {pool.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-navy-900">{r.fullName}</div>
                    <div className="text-ink-muted">{r.email}</div>
                  </td>
                  <td className="px-4 py-3">{r.institution || '—'} {r.country ? `(${r.country})` : ''}</td>
                  <td className="px-4 py-3">{r.researchInterests.join(', ') || '—'}</td>
                  <td className="px-4 py-3 font-mono">{r.activeWorkload}/{r.maxActiveReviews}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setTaskTargetId(r.id)}
                      className="rounded bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-navy-800"
                    >
                      + Assign Task
                    </button>
                  </td>
                </tr>
              ))}
              {pool.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-ink-muted">No verified reviewers match your search. Invite one above!</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reviewer Task Assignment & List */}
      <div className="border-t border-border-hairline pt-6">
        <h2 className="mb-3 text-sm font-bold text-navy-900">Reviewer Tasks &amp; Assignments</h2>
        <EditorialTasksPanel
          key={journalId}
          journalId={journalId}
          scope="reviewer"
          preselectedUserId={taskTargetId}
        />
      </div>
    </div>
  );
}
