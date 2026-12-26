'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Filter, X } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { KpiCard, StatusBreakdownList, TrendBarChart } from '@/components/AnalyticsCharts';
import { apiRequest, ApiError, formatDateOnly } from '@/lib/api';

interface AnalyticsPayload {
  kpis: {
    totalJournals: number;
    activeJournals: number;
    draftJournals: number;
    archivedJournals: number;
    unassignedJournals: number;
    chiefEditors: number;
    pendingInvitations: number;
    editorialBoardMembers: number;
    reviewers: number;
    authors: number;
    totalManuscripts: number;
    submitted: number;
    underReview: number;
    decisionPending: number;
    revisionRequested: number;
    accepted: number;
    rejected: number;
    publishedArticles: number;
    overdueReviews: number;
    avgReviewTurnaroundDays: number | null;
    avgTimeToFirstDecisionDays: number | null;
    reviewAcceptanceRate: number | null;
  };
  submissionsTrend: Array<{ month: string; count: number }>;
  statusDistribution: Array<{ status: string; count: number }>;
  journalComparison: Array<{
    id: string;
    name: string;
    acronym: string;
    status: string;
    hasChiefEditor: boolean;
    totalManuscripts: number;
    underReview: number;
    decisionPending: number;
    accepted: number;
    rejected: number;
    overdueReviews: number;
  }>;
  editorWorkload: Array<{
    id: string;
    fullName: string;
    email: string;
    active: number;
    decisionPending: number;
    completed: number;
  }>;
  reviewerWorkload: Array<{
    id: string;
    fullName: string;
    email: string;
    active: number;
    completed: number;
    overdue: number;
  }>;
  metricDefinitions: Record<string, string>;
}

interface DrilldownRow {
  id: string;
  manuscriptNumber: string;
  title: string;
  status: string;
  articleType: string;
  createdAt: string;
  journal: { id: string; acronym: string; name: string };
  author: { fullName: string; email: string };
  assignedEditor: { fullName: string } | null;
}

function AnalyticsInner() {
  const searchParams = useSearchParams();
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [journalId, setJournalId] = useState('');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [articleType, setArticleType] = useState('');

  const [drillTitle, setDrillTitle] = useState<string | null>(null);
  const [drillRows, setDrillRows] = useState<DrilldownRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      if (journalId) qs.set('journalId', journalId);
      if (statusFilter) qs.set('status', statusFilter);
      if (articleType) qs.set('articleType', articleType);
      const res = await apiRequest<AnalyticsPayload>(
        `/platform/analytics/overview?${qs.toString()}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load platform analytics.');
    }
  }, [from, to, journalId, statusFilter, articleType]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDrilldown = async (label: string, params: { journalId?: string; status?: string }) => {
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (params.journalId || journalId) qs.set('journalId', params.journalId || journalId);
      if (params.status) qs.set('status', params.status);
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const res = await apiRequest<{ data: DrilldownRow[] }>(
        `/platform/analytics/drilldown?${qs.toString()}`,
      );
      setDrillTitle(label);
      setDrillRows(res.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load drill-down records.');
    }
  };

  const k = data?.kpis;

  return (
    <DashboardShell title="Platform Analytics" breadcrumb="Super Admin · Reporting">
      {error && <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}

      {/* Filter Bar */}
      <div className="mb-5 flex flex-wrap items-end gap-3 rounded-lg border border-border-hairline bg-white p-4">
        <div className="flex items-center gap-1.5 text-xs font-bold text-navy-900">
          <Filter className="h-3.5 w-3.5" /> Filters
        </div>
        <div>
          <label className="block text-[10px] font-semibold uppercase text-ink-muted">From</label>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-0.5 rounded border border-slate-200 px-2.5 py-1 text-xs" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold uppercase text-ink-muted">To</label>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-0.5 rounded border border-slate-200 px-2.5 py-1 text-xs" />
        </div>
        <div>
          <label className="block text-[10px] font-semibold uppercase text-ink-muted">Journal</label>
          <select value={journalId} onChange={(e) => setJournalId(e.target.value)} className="mt-0.5 rounded border border-slate-200 px-2.5 py-1 text-xs">
            <option value="">All Journals</option>
            {(data?.journalComparison ?? []).map((j) => (
              <option key={j.id} value={j.id}>{j.acronym}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold uppercase text-ink-muted">Status</label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="mt-0.5 rounded border border-slate-200 px-2.5 py-1 text-xs">
            <option value="">All Statuses</option>
            <option value="SUBMITTED">Submitted</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="DECISION_PENDING">Decision Pending</option>
            <option value="REVISION_REQUESTED">Revision Requested</option>
            <option value="ACCEPTED">Accepted</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold uppercase text-ink-muted">Article Type</label>
          <select value={articleType} onChange={(e) => setArticleType(e.target.value)} className="mt-0.5 rounded border border-slate-200 px-2.5 py-1 text-xs">
            <option value="">All Types</option>
            <option value="ORIGINAL_RESEARCH">Original Research</option>
            <option value="REVIEW_ARTICLE">Review Article</option>
            <option value="SHORT_COMMUNICATION">Short Communication</option>
            <option value="TECHNICAL_NOTE">Technical Note</option>
          </select>
        </div>
        {(from || to || journalId || statusFilter || articleType) && (
          <button
            type="button"
            onClick={() => {
              setFrom('');
              setTo('');
              setJournalId('');
              setStatusFilter('');
              setArticleType('');
            }}
            className="rounded border border-border-hairline px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            Clear
          </button>
        )}
      </div>

      {/* KPI Cards (Clickable Drill-Downs) */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard label="Total Manuscripts" value={k?.totalManuscripts ?? '—'} tone="navy" onClick={() => void openDrilldown('All Matching Manuscripts', {})} />
        <KpiCard label="Under Review" value={k?.underReview ?? '—'} tone="navy" onClick={() => void openDrilldown('Manuscripts Under Review', { status: 'UNDER_REVIEW,REVIEWER_INVITED,RE_REVIEW' })} />
        <KpiCard label="Decision Pending" value={k?.decisionPending ?? '—'} tone="amber" onClick={() => void openDrilldown('Decision Pending Manuscripts', { status: 'DECISION_PENDING,REVIEWS_RECEIVED' })} />
        <KpiCard label="Accepted" value={k?.accepted ?? '—'} tone="emerald" onClick={() => void openDrilldown('Accepted Manuscripts', { status: 'ACCEPTED,PRODUCTION' })} />
        <KpiCard label="Rejected" value={k?.rejected ?? '—'} tone="red" onClick={() => void openDrilldown('Rejected Manuscripts', { status: 'REJECTED' })} />
        <KpiCard label="Published Articles" value={k?.publishedArticles ?? '—'} tone="emerald" href="/articles" />
        <KpiCard label="Overdue Reviews" value={k?.overdueReviews ?? '—'} tone={(k?.overdueReviews ?? 0) > 0 ? 'red' : 'default'} />
        <KpiCard
          label="Avg Review Turnaround"
          value={k?.avgReviewTurnaroundDays != null ? `${k.avgReviewTurnaroundDays}d` : 'N/A'}
          hint="Invite → submitted review"
        />
        <KpiCard
          label="Avg 1st Decision"
          value={k?.avgTimeToFirstDecisionDays != null ? `${k.avgTimeToFirstDecisionDays}d` : 'N/A'}
          hint="Submit → first decision"
        />
        <KpiCard
          label="Review Accept Rate"
          value={k?.reviewAcceptanceRate != null ? `${k.reviewAcceptanceRate}%` : 'N/A'}
          hint="Of responded invites"
        />
      </div>

      {/* Charts */}
      <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-lg border border-border-hairline bg-white p-5 lg:col-span-2">
          <h2 className="mb-1 text-sm font-bold text-navy-900">Submissions Trend</h2>
          <p className="mb-3 text-[11px] text-ink-muted">Grouped by submission month from real manuscript records</p>
          <TrendBarChart data={data?.submissionsTrend ?? []} />
        </section>
        <section className="rounded-lg border border-border-hairline bg-white p-5">
          <h2 className="mb-1 text-sm font-bold text-navy-900">Status Distribution</h2>
          <p className="mb-3 text-[11px] text-ink-muted">Click any bar to inspect manuscripts</p>
          <StatusBreakdownList
            data={data?.statusDistribution ?? []}
            onSelectStatus={(st) => void openDrilldown(`Status: ${st.replace(/_/g, ' ')}`, { status: st })}
          />
        </section>
      </div>

      {/* Journal Comparison Table */}
      <section className="mb-6 overflow-x-auto rounded-lg border border-border-hairline bg-white">
        <h2 className="border-b border-border-hairline px-5 py-3 text-sm font-bold text-navy-900">
          Journal-by-Journal Comparison
        </h2>
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="border-b border-border-hairline bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
            <tr>
              <th className="px-4 py-2.5">Journal</th>
              <th className="px-3 py-2.5">Chief Editor</th>
              <th className="px-3 py-2.5 text-center">Total</th>
              <th className="px-3 py-2.5 text-center">Under Review</th>
              <th className="px-3 py-2.5 text-center">Decision Pending</th>
              <th className="px-3 py-2.5 text-center">Accepted</th>
              <th className="px-3 py-2.5 text-center">Rejected</th>
              <th className="px-3 py-2.5 text-center">Overdue Rev.</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {(data?.journalComparison ?? []).map((j) => (
              <tr
                key={j.id}
                onClick={() => void openDrilldown(`Journal: ${j.acronym}`, { journalId: j.id })}
                className="cursor-pointer hover:bg-slate-50"
              >
                <td className="px-4 py-2.5">
                  <span className="font-mono font-bold text-navy-900">{j.acronym}</span>
                  <span className="ml-2 text-ink-muted">{j.name}</span>
                </td>
                <td className="px-3 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${j.hasChiefEditor ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                    {j.hasChiefEditor ? 'Assigned' : 'Unassigned'}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-center font-semibold">{j.totalManuscripts}</td>
                <td className="px-3 py-2.5 text-center">{j.underReview}</td>
                <td className="px-3 py-2.5 text-center">{j.decisionPending}</td>
                <td className="px-3 py-2.5 text-center text-emerald-700">{j.accepted}</td>
                <td className="px-3 py-2.5 text-center text-red-700">{j.rejected}</td>
                <td className="px-3 py-2.5 text-center">{j.overdueReviews}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Workload Tables */}
      <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-border-hairline bg-white">
          <h2 className="border-b border-border-hairline px-5 py-3 text-sm font-bold text-navy-900">Editorial Workload</h2>
          <div className="divide-y divide-border-hairline text-xs">
            {(data?.editorWorkload ?? []).map((e) => (
              <div key={e.id} className="flex items-center justify-between px-5 py-2.5">
                <div>
                  <div className="font-semibold text-navy-900">{e.fullName}</div>
                  <div className="text-[11px] text-ink-muted">{e.email}</div>
                </div>
                <div className="text-right text-[11px]">
                  <span className="font-bold text-navy-900">{e.active}</span> active ·{' '}
                  <span className="font-semibold text-amber-700">{e.decisionPending}</span> pending ·{' '}
                  <span className="text-emerald-700">{e.completed}</span> done
                </div>
              </div>
            ))}
            {(data?.editorWorkload ?? []).length === 0 && (
              <p className="px-5 py-6 text-center text-xs text-ink-muted">No manuscripts assigned to editors yet.</p>
            )}
          </div>
        </section>

        <section className="rounded-lg border border-border-hairline bg-white">
          <h2 className="border-b border-border-hairline px-5 py-3 text-sm font-bold text-navy-900">Reviewer Workload</h2>
          <div className="divide-y divide-border-hairline text-xs">
            {(data?.reviewerWorkload ?? []).map((r) => (
              <div key={r.id} className="flex items-center justify-between px-5 py-2.5">
                <div>
                  <div className="font-semibold text-navy-900">{r.fullName}</div>
                  <div className="text-[11px] text-ink-muted">{r.email}</div>
                </div>
                <div className="text-right text-[11px]">
                  <span className="font-bold text-navy-900">{r.active}</span> active ·{' '}
                  <span className={r.overdue > 0 ? 'font-semibold text-red-700' : 'text-slate-500'}>{r.overdue} overdue</span> ·{' '}
                  <span className="text-emerald-700">{r.completed}</span> done
                </div>
              </div>
            ))}
            {(data?.reviewerWorkload ?? []).length === 0 && (
              <p className="px-5 py-6 text-center text-xs text-ink-muted">No reviewer assignments recorded yet.</p>
            )}
          </div>
        </section>
      </div>

      {/* Metric Definitions */}
      {data?.metricDefinitions && (
        <section className="rounded-lg border border-border-hairline bg-slate-50 p-4 text-[11px] text-slate-600">
          <h3 className="mb-1.5 font-bold uppercase tracking-wider text-navy-900">Metric Definitions</h3>
          <ul className="space-y-1">
            {Object.entries(data.metricDefinitions).map(([kName, def]) => (
              <li key={kName}>
                <strong className="text-navy-900">{kName}:</strong> {def}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Drill-down Drawer Modal */}
      {drillTitle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-lg bg-white p-6 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-border-hairline pb-3">
              <h2 className="text-sm font-bold text-navy-900">{drillTitle} ({drillRows.length})</h2>
              <button type="button" onClick={() => setDrillTitle(null)} className="text-slate-400 hover:text-navy-900">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="divide-y divide-border-hairline text-xs">
              {drillRows.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-navy-900">
                      <span className="font-mono text-gold-700">{m.manuscriptNumber}</span> — {m.title}
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      {m.journal.acronym} · Author: {m.author.fullName} · {formatDateOnly(m.createdAt)}
                      {m.assignedEditor ? ` · Editor: ${m.assignedEditor.fullName}` : ''}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold">{m.status}</span>
                    <Link href={`/manuscripts/${m.id}`} className="font-semibold text-navy-900 hover:underline">
                      Open →
                    </Link>
                  </div>
                </div>
              ))}
              {drillRows.length === 0 && (
                <p className="py-8 text-center text-xs text-ink-muted">No manuscripts match this drill-down selection.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}

export default function PlatformAnalyticsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-ink-muted">Loading analytics…</div>}>
      <AnalyticsInner />
    </Suspense>
  );
}
