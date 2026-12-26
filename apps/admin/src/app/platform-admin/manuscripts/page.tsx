'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Search } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest, ApiError, formatDateOnly } from '@/lib/api';

interface MsMonitorRow {
  id: string;
  manuscriptNumber: string;
  title: string;
  status: string;
  journal: { id: string; acronym: string; name: string };
  author: { fullName: string; email: string };
  assignedEditor: { fullName: string; email: string } | null;
  reviewerTotal: number;
  reviewsSubmitted: number;
  overdueReviews: number;
  submittedAt: string | null;
  updatedAt: string;
}

export default function ManuscriptMonitoringPage() {
  const [rows, setRows] = useState<MsMonitorRow[]>([]);
  const [status, setStatus] = useState('ALL');
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (status !== 'ALL') qs.set('status', status);
      if (q.trim()) qs.set('q', q.trim());
      const res = await apiRequest<{ data: MsMonitorRow[] }>(`/supervisory/manuscripts?${qs.toString()}`);
      setRows(res.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load manuscript monitoring.');
    }
  }, [status, q]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <DashboardShell title="Manuscript Monitoring" breadcrumb="Editorial Oversight · Read-Only Visibility">
      {error && <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}

      <div className="mb-4 rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
        Oversight view: Monitor screening, editor assignments, reviewer progress, and bottlenecks without altering confidential peer review decisions.
      </div>

      <div className="mb-4 flex flex-wrap gap-2 rounded-lg border border-border-hairline bg-white p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search ID, title, or author…"
            className="w-full rounded-md border border-slate-200 py-1.5 pl-8 pr-3 text-xs"
          />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs">
          <option value="ALL">All Statuses</option>
          <option value="SUBMITTED">Submitted</option>
          <option value="INITIAL_SCREENING">Initial Screening</option>
          <option value="UNDER_REVIEW">Under Review</option>
          <option value="DECISION_PENDING">Decision Pending</option>
          <option value="REVISION_REQUESTED">Revision Requested</option>
          <option value="ACCEPTED">Accepted</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border-hairline bg-white">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead className="border-b border-border-hairline bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
            <tr>
              <th className="px-4 py-3">Manuscript</th>
              <th className="px-3 py-3">Journal</th>
              <th className="px-3 py-3">Assigned Editor</th>
              <th className="px-3 py-3 text-center">Reviews</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">Submitted</th>
              <th className="px-4 py-3 text-right">Inspect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {rows.map((m) => (
              <tr key={m.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <div className="font-mono text-[10px] font-bold text-gold-700">{m.manuscriptNumber}</div>
                  <div className="font-semibold text-navy-900">{m.title}</div>
                  <div className="text-[10px] text-ink-muted">Author: {m.author.fullName}</div>
                </td>
                <td className="px-3 py-3 font-mono font-bold text-navy-800">{m.journal.acronym}</td>
                <td className="px-3 py-3">{m.assignedEditor?.fullName || <span className="italic text-amber-700">Unassigned</span>}</td>
                <td className="px-3 py-3 text-center">
                  <span className="font-mono">{m.reviewsSubmitted}/{m.reviewerTotal}</span>
                  {m.overdueReviews > 0 && (
                    <span className="block text-[10px] font-bold text-red-700">{m.overdueReviews} overdue</span>
                  )}
                </td>
                <td className="px-3 py-3">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold">{m.status.replace(/_/g, ' ')}</span>
                </td>
                <td className="px-3 py-3 text-[11px] text-ink-muted">{formatDateOnly(m.submittedAt)}</td>
                <td className="px-4 py-3 text-right">
                  <Link href={`/manuscripts/${m.id}`} className="rounded border border-border-hairline px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:bg-slate-50">
                    Inspect
                  </Link>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-xs text-ink-muted">No manuscripts recorded yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </DashboardShell>
  );
}
