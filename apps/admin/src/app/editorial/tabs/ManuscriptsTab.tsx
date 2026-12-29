'use client';

import Link from 'next/link';
import { MANUSCRIPT_STATUS_LABELS } from '@ijfma/shared-types';
import { apiRequest } from '@/lib/api';
import type { ManuscriptRow, TeamMember } from '../types';
import type { TabMessages } from '../useTabMessages';

interface ManuscriptsTabProps {
  manuscripts: ManuscriptRow[];
  team: TeamMember[];
  messages: TabMessages;
  onChanged: () => Promise<void>;
}

/** All papers of the journal, with the board member who handles each. */
export function ManuscriptsTab({ manuscripts, team, messages, onChanged }: ManuscriptsTabProps) {
  async function assignManuscriptTo(manuscriptId: string, editorId: string) {
    if (!editorId) return;
    await messages.run(async () => {
      await apiRequest(`/editorial/manuscripts/${manuscriptId}/assign-editor`, {
        method: 'POST',
        body: JSON.stringify({ editorId }),
      });
      await onChanged();
      return 'Manuscript assigned.';
    }, 'Assignment failed.');
  }

  return (
    <div className="table-wrapper rounded border border-border-hairline bg-white">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-border-hairline bg-surface uppercase text-ink-muted">
            <th className="px-4 py-3 font-semibold">ID</th>
            <th className="px-4 py-3 font-semibold">Title &amp; Author</th>
            <th className="px-4 py-3 font-semibold">Assigned Board Member</th>
            <th className="px-4 py-3 font-semibold">Reviews</th>
            <th className="px-4 py-3 font-semibold">Status</th>
            <th className="px-4 py-3 text-right font-semibold">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border-hairline">
          {manuscripts.map((m) => (
            <tr key={m.id}>
              <td className="px-4 py-3 font-mono font-semibold text-navy-900">{m.manuscriptNumber}</td>
              <td className="px-4 py-3">
                <div className="font-semibold text-navy-900">{m.title}</div>
                <div className="text-ink-muted">{m.author.fullName}</div>
              </td>
              <td className="px-4 py-3">
                <select
                  value={m.assignedEditor?.id || ''}
                  onChange={(e) => void assignManuscriptTo(m.id, e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                >
                  <option value="">Unassigned</option>
                  {team.filter((t) => t.isActive).map((t) => (
                    <option key={t.userId} value={t.userId}>
                      {t.user.fullName}{t.designation ? ` (${t.designation})` : ''}
                    </option>
                  ))}
                </select>
              </td>
              <td className="px-4 py-3 font-mono">{m.submittedReviews}/{m.reviewerCount}</td>
              <td className="px-4 py-3">{MANUSCRIPT_STATUS_LABELS[m.status] || m.status}</td>
              <td className="px-4 py-3 text-right">
                <Link href={`/manuscripts/${m.id}`} className="rounded border border-navy-900 px-2.5 py-1 font-semibold text-navy-900 hover:bg-slate-50">
                  Open
                </Link>
              </td>
            </tr>
          ))}
          {manuscripts.length === 0 && (
            <tr><td colSpan={6} className="px-4 py-8 text-center text-ink-muted">No manuscripts submitted to this journal yet.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
