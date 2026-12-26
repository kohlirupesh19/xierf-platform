'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Eye, MessageSquarePlus, Search, X } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { KpiCard } from '@/components/AnalyticsCharts';
import { apiRequest, ApiError, formatDateOnly } from '@/lib/api';

interface JournalOpt {
  id: string;
  acronym: string;
  name: string;
}

interface ReviewRow {
  id: string;
  referenceCode: string;
  resourceType: string;
  resourceTitle: string;
  currentVersion: number;
  status: string;
  priority: string;
  deadline: string | null;
  submittedAt: string;
  decisionReason: string | null;
  journal: { id: string; acronym: string; name: string };
  submittedBy: { fullName: string; email: string } | null;
  latestSubmission: {
    versionNumber: number;
    changeSummary: string | null;
    submittedByName: string | null;
    createdAt: string;
  } | null;
  _count: { comments: number; decisions: number; versions: number };
}

interface Summary {
  total?: number;
  pending: number;
  resubmitted: number;
  changesRequested: number;
  approved: number;
  rejected: number;
}

const STATUS_LABEL: Record<string, string> = {
  CHANGES_REQUESTED: 'WAITING FOR EDITOR',
  RESUBMITTED: 'CHANGES SUBMITTED',
  PENDING_REVIEW: 'NEEDS CHECK',
  UNDER_REVIEW: 'CHECKING',
  APPROVED: 'ACCEPTED',
  REJECTED: 'ASKED TO REDO',
  DRAFT: 'DRAFT',
};

const STATUS_BADGE: Record<string, string> = {
  CHANGES_REQUESTED: 'bg-orange-100 text-orange-800',
  RESUBMITTED: 'bg-sky-100 text-sky-900',
  PENDING_REVIEW: 'bg-amber-100 text-amber-800',
  UNDER_REVIEW: 'bg-indigo-100 text-indigo-800',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-red-100 text-red-800',
  DRAFT: 'bg-slate-200 text-slate-700',
};

const AREA_OPTIONS = [
  { value: 'JOURNAL_PROFILE', label: 'General / Quality / Journal Info' },
  { value: 'JOURNAL_PAGE', label: 'Journal Page / Content' },
  { value: 'JOURNAL_POLICY', label: 'Journal Policy' },
  { value: 'JOURNAL_NAVIGATION', label: 'Journal Menu / Navigation' },
  { value: 'EDITORIAL_BOARD', label: 'Editorial Board / Team' },
  { value: 'SPECIAL_ISSUE', label: 'Special Issue' },
  { value: 'CALL_FOR_PAPERS', label: 'Call for Papers' },
  { value: 'JOURNAL_ANNOUNCEMENT', label: 'Notice / Announcement' },
];

const PRIORITY_BADGE: Record<string, string> = {
  CRITICAL: 'bg-red-600 text-white',
  HIGH: 'bg-orange-100 text-orange-800',
  NORMAL: 'bg-slate-100 text-slate-700',
  LOW: 'bg-slate-50 text-slate-500',
};

function ReviewsInner() {
  const sp = useSearchParams();
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [journals, setJournals] = useState<JournalOpt[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [status, setStatus] = useState(sp.get('status') || 'ALL');
  const [journalFilter, setJournalFilter] = useState(sp.get('journalId') || '');
  const [priority, setPriority] = useState(sp.get('priority') || 'ALL');
  const [overdueOnly, setOverdueOnly] = useState(sp.get('overdue') === 'true');
  const [q, setQ] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // New Change Request Modal
  const [showNewModal, setShowNewModal] = useState(sp.get('new') === '1');
  const [newJournalId, setNewJournalId] = useState('');
  const [newArea, setNewArea] = useState('JOURNAL_PROFILE');
  const [newTitle, setNewTitle] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newPriority, setNewPriority] = useState<'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL'>('NORMAL');
  const [newDeadline, setNewDeadline] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (status !== 'ALL') qs.set('status', status);
      if (journalFilter) qs.set('journalId', journalFilter);
      if (priority !== 'ALL') qs.set('priority', priority);
      if (overdueOnly) qs.set('overdue', 'true');
      if (q.trim()) qs.set('q', q.trim());
      qs.set('sort', 'newest');
      const [res, jRes] = await Promise.all([
        apiRequest<{ summary: Summary; data: ReviewRow[] }>(`/supervisory/reviews?${qs.toString()}`),
        apiRequest<{ data: JournalOpt[] }>('/admin/journals'),
      ]);
      setSummary(res.summary);
      setRows(res.data);
      setJournals(jRes.data);
      if (!newJournalId && jRes.data[0]) setNewJournalId(jRes.data[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load change requests.');
    }
  }, [status, journalFilter, priority, overdueOnly, q, newJournalId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function sendNewRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!newJournalId || !newSummary.trim()) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ reviewRequest: { id: string; referenceCode: string } }>(
        '/supervisory/request-page-change',
        {
          method: 'POST',
          body: JSON.stringify({
            journalId: newJournalId,
            resourceType: newArea,
            title: newTitle.trim() || null,
            summary: newSummary.trim(),
            priority: newPriority,
            deadline: newDeadline || null,
          }),
        },
      );
      setNotice(`Change request sent to Chief Editor (${res.reviewRequest.referenceCode}).`);
      setShowNewModal(false);
      setNewTitle('');
      setNewSummary('');
      setNewDeadline('');
      setNewPriority('NORMAL');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send change request.');
    } finally {
      setSending(false);
    }
  }

  return (
    <DashboardShell
      title="Ask for Changes"
      breadcrumb="Send instructions · Check submitted changes · Accept or ask to redo"
      actions={
        <button
          type="button"
          onClick={() => setShowNewModal(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" /> Ask Chief Editor for Changes
        </button>
      }
    >
      {error && <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
        <span>
          This page is for <strong>journal quality, pages, policies, menu, and info</strong> change requests.
        </span>
        <Link href="/platform-admin/publications" className="font-bold underline hover:text-navy-900">
          Review Volumes, Issues &amp; Articles →
        </Link>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiCard
          label="Waiting for Editor"
          value={summary?.changesRequested ?? '—'}
          hint="Sent to Chief Editor"
          tone="amber"
          onClick={() => setStatus('CHANGES_REQUESTED')}
        />
        <KpiCard
          label="Changes Submitted"
          value={summary?.resubmitted ?? '—'}
          hint="Ready to accept or redo"
          tone="navy"
          onClick={() => setStatus('RESUBMITTED')}
        />
        <KpiCard
          label="Accepted"
          value={summary?.approved ?? '—'}
          hint="Done & checked"
          tone="emerald"
          onClick={() => setStatus('APPROVED')}
        />
        <KpiCard
          label="All Requests"
          value={summary?.total ?? '—'}
          hint="Show everything"
          onClick={() => setStatus('ALL')}
        />
      </div>

      {/* Filters */}
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-border-hairline bg-white p-3">
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search journal, topic, or code…"
            className="w-full rounded-md border border-slate-200 py-1.5 pl-8 pr-3 text-xs"
          />
        </div>
        <select value={journalFilter} onChange={(e) => setJournalFilter(e.target.value)} className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs">
          <option value="">All Journals</option>
          {journals.map((j) => (
            <option key={j.id} value={j.id}>{j.acronym}</option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs">
          <option value="ALL">All Statuses</option>
          <option value="CHANGES_REQUESTED">Waiting for Editor</option>
          <option value="RESUBMITTED">Changes Submitted (Check Now)</option>
          <option value="PENDING_REVIEW">Needs Check</option>
          <option value="APPROVED">Accepted</option>
        </select>
        <select value={priority} onChange={(e) => setPriority(e.target.value)} className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs">
          <option value="ALL">All Priorities</option>
          <option value="CRITICAL">Urgent</option>
          <option value="HIGH">High</option>
          <option value="NORMAL">Normal</option>
          <option value="LOW">Low</option>
        </select>
        <label className="flex items-center gap-1.5 px-2 text-xs text-slate-700">
          <input type="checkbox" checked={overdueOnly} onChange={(e) => setOverdueOnly(e.target.checked)} />
          Late only
        </label>
      </div>

      {/* Mobile card list */}
      <div className="space-y-3 md:hidden">
        {rows.map((r) => (
          <div key={r.id} className="rounded-lg border border-border-hairline bg-white p-4 text-xs space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-mono text-[10px] font-bold text-gold-700">{r.referenceCode} · {r.journal.acronym}</div>
                <div className="font-semibold text-navy-900 break-words">{r.resourceTitle}</div>
              </div>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[r.status] || 'bg-slate-100'}`}>
                {STATUS_LABEL[r.status] || r.status.replace(/_/g, ' ')}
              </span>
            </div>
            {r.status === 'RESUBMITTED' && r.latestSubmission?.changeSummary && (
              <p className="rounded border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] text-sky-900">
                <strong>Editor submitted:</strong> {r.latestSubmission.changeSummary}
              </p>
            )}
            <div className="flex items-center justify-between pt-1">
              <span className="text-[10px] text-ink-muted">
                {r.deadline ? `Due ${formatDateOnly(r.deadline)}` : formatDateOnly(r.submittedAt)}
              </span>
              <Link
                href={`/platform-admin/reviews/${r.id}`}
                className="inline-flex items-center gap-1 rounded-md bg-navy-900 px-3 py-1.5 text-[11px] font-semibold text-white"
              >
                <Eye className="h-3.5 w-3.5" /> {r.status === 'RESUBMITTED' ? 'Check Changes' : 'Open'}
              </Link>
            </div>
          </div>
        ))}
        {rows.length === 0 && (
          <p className="rounded-lg border border-border-hairline bg-white p-8 text-center text-xs text-ink-muted">
            No change requests yet. Click &ldquo;Ask Chief Editor for Changes&rdquo; above to send one.
          </p>
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-lg border border-border-hairline bg-white md:block">
        <table className="w-full min-w-[780px] text-left text-xs">
          <thead className="border-b border-border-hairline bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
            <tr>
              <th className="px-4 py-3">Request / Topic</th>
              <th className="px-3 py-3">Journal</th>
              <th className="px-3 py-3">Latest Update</th>
              <th className="px-3 py-3">Priority</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">Due</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-3">
                  <div className="font-mono text-[10px] font-bold text-gold-700">{r.referenceCode} · v{r.currentVersion}</div>
                  <div className="font-semibold text-navy-900">{r.resourceTitle}</div>
                  <div className="text-[10px] text-ink-muted">{r.resourceType.replace(/_/g, ' ')}</div>
                </td>
                <td className="px-3 py-3 font-mono font-bold text-navy-800">{r.journal.acronym}</td>
                <td className="max-w-xs px-3 py-3">
                  {r.status === 'RESUBMITTED' && r.latestSubmission?.changeSummary ? (
                    <div className="text-[11px] text-sky-900 line-clamp-2">
                      <strong>Submitted:</strong> {r.latestSubmission.changeSummary}
                    </div>
                  ) : r.decisionReason ? (
                    <div className="text-[11px] text-slate-600 line-clamp-2">{r.decisionReason}</div>
                  ) : (
                    <span className="text-ink-muted">—</span>
                  )}
                </td>
                <td className="px-3 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${PRIORITY_BADGE[r.priority] || PRIORITY_BADGE.NORMAL}`}>
                    {r.priority === 'CRITICAL' ? 'URGENT' : r.priority}
                  </span>
                </td>
                <td className="px-3 py-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${STATUS_BADGE[r.status] || 'bg-slate-100'}`}>
                    {STATUS_LABEL[r.status] || r.status.replace(/_/g, ' ')}
                  </span>
                </td>
                <td className="px-3 py-3 text-[11px] text-ink-muted">{formatDateOnly(r.deadline)}</td>
                <td className="px-4 py-3 text-right">
                  <Link
                    href={`/platform-admin/reviews/${r.id}`}
                    className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-[11px] font-semibold text-white ${
                      r.status === 'RESUBMITTED' ? 'bg-sky-700 hover:bg-sky-800' : 'bg-navy-900 hover:bg-navy-800'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" /> {r.status === 'RESUBMITTED' ? 'Check Changes' : 'Open'}
                  </Link>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-xs text-ink-muted">
                  No change requests match your filter. Click &ldquo;Ask Chief Editor for Changes&rdquo; to send one.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Send Change Request Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4">
          <form onSubmit={sendNewRequest} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border-hairline pb-3">
              <div>
                <h2 className="text-base font-bold text-navy-900">Ask Chief Editor for Changes</h2>
                <p className="text-xs text-ink-muted">Sent directly to that journal&apos;s Chief Editor.</p>
              </div>
              <button type="button" onClick={() => setShowNewModal(false)} className="text-slate-400 hover:text-navy-900">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold">Which Journal? *</label>
                <select
                  required
                  value={newJournalId}
                  onChange={(e) => setNewJournalId(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
                >
                  {journals.map((j) => (
                    <option key={j.id} value={j.id}>{j.acronym} — {j.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold">Area / Part</label>
                <select
                  value={newArea}
                  onChange={(e) => setNewArea(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
                >
                  {AREA_OPTIONS.map((a) => (
                    <option key={a.value} value={a.value}>{a.label}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold">Short Subject (optional)</label>
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Improve journal quality guidelines & ethics page"
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold">What should the Chief Editor change? *</label>
              <textarea
                required
                rows={4}
                value={newSummary}
                onChange={(e) => setNewSummary(e.target.value)}
                placeholder="Explain clearly what needs to be fixed or improved…"
                className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold">Priority</label>
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as typeof newPriority)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
                >
                  <option value="LOW">Low</option>
                  <option value="NORMAL">Normal</option>
                  <option value="HIGH">High</option>
                  <option value="CRITICAL">Urgent</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold">Due Date (optional)</label>
                <input
                  type="date"
                  value={newDeadline}
                  onChange={(e) => setNewDeadline(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-2.5 py-2 text-xs"
                />
              </div>
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-border-hairline pt-3 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setShowNewModal(false)} className="rounded border border-border-hairline px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button disabled={sending} type="submit" className="rounded bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50">
                {sending ? 'Sending…' : 'Send Change Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </DashboardShell>
  );
}

export default function SupervisoryReviewsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-ink-muted">Loading change requests…</div>}>
      <ReviewsInner />
    </Suspense>
  );
}
