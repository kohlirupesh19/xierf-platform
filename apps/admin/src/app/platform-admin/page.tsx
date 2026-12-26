'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  MessageSquare,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { KpiCard } from '@/components/AnalyticsCharts';
import { apiRequest, ApiError, formatDateOnly, formatDateTime } from '@/lib/api';

interface SupervisoryOverview {
  kpis: {
    totalJournals: number;
    activeJournals: number;
    unassignedJournals: number;
    activeChiefEditors: number;
    pendingChiefInvites: number;
    totalPendingReviews: number;
    newAwaitingReview: number;
    changesRequested: number;
    resubmitted: number;
    approvedThisMonth: number;
    rejectedTotal: number;
    overdueReviews: number;
    criticalAlerts: number;
    unreadDiscussions: number;
  };
  priorityQueue: Array<{
    id: string;
    referenceCode: string;
    resourceType: string;
    resourceTitle: string;
    status: string;
    priority: string;
    currentVersion: number;
    deadline: string | null;
    submittedAt: string;
    journal: { id: string; acronym: string; name: string };
    submittedBy: { fullName: string; email: string } | null;
    latestSubmission?: {
      versionNumber: number;
      changeSummary: string | null;
      submittedByName: string | null;
      createdAt: string;
    } | null;
  }>;
  changesRequested: Array<{
    id: string;
    referenceCode: string;
    resourceType: string;
    resourceTitle: string;
    deadline: string | null;
    journal: { acronym: string };
    submittedBy: { fullName: string } | null;
  }>;
  journalHealth: Array<{
    id: string;
    name: string;
    acronym: string;
    status: string;
    hasChiefEditor: boolean;
    chiefEditors: Array<{ fullName: string; email: string }>;
    pendingReviewCount: number;
    _count: { volumes: number; issues: number; articles: number; manuscripts: number };
  }>;
  alerts: Array<{ severity: 'CRITICAL' | 'WARNING'; label: string; detail: string; href: string }>;
  recentActivity: Array<{
    id: string;
    actorEmail: string | null;
    resourceType: string;
    summary: string;
    reviewRequestId: string | null;
    createdAt: string;
    journal: { acronym: string } | null;
  }>;
  recentDecisions: Array<{
    id: string;
    decision: string;
    summary: string | null;
    decidedBy: string;
    createdAt: string;
    reviewRequest: { id: string; referenceCode: string; resourceTitle: string; journal: { acronym: string } };
  }>;
}

export default function PlatformAdminSupervisoryDashboard() {
  const [data, setData] = useState<SupervisoryOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<SupervisoryOverview>('/supervisory/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load supervisory dashboard.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const k = data?.kpis;

  return (
    <DashboardShell
      title="Home"
      breadcrumb="Check journals · Ask for changes · Accept or ask to redo"
      actions={
        <div className="flex flex-wrap gap-2">
          <Link
            href="/platform-admin/reviews?new=1"
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            <MessageSquare className="h-3.5 w-3.5" /> Ask for Changes
          </Link>
          <Link
            href="/platform-admin/reviews?status=RESUBMITTED"
            className="inline-flex items-center gap-1.5 rounded-md bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <Eye className="h-3.5 w-3.5" /> Submitted Changes
          </Link>
          <Link
            href="/platform-admin/assignments"
            className="inline-flex items-center gap-1.5 rounded-md border border-border-hairline bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50"
          >
            <UserCheck className="h-3.5 w-3.5" /> Chief Editors
          </Link>
        </div>
      }
    >
      {error && (
        <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Simple Summary Cards */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiCard
          label="All Journals"
          value={k?.totalJournals ?? '—'}
          hint={k ? `${k.activeJournals} live · ${k.unassignedJournals} no editor` : undefined}
          tone="navy"
          href="/platform-admin/journal-monitoring"
        />
        <KpiCard
          label="Chief Editors"
          value={k?.activeChiefEditors ?? '—'}
          hint={`${k?.pendingChiefInvites ?? 0} invited`}
          tone="navy"
          href="/platform-admin/assignments"
        />
        <KpiCard
          label="Changes Submitted"
          value={k?.resubmitted ?? '—'}
          hint="Check & accept or redo"
          tone={(k?.resubmitted ?? 0) > 0 ? 'navy' : 'emerald'}
          href="/platform-admin/reviews?status=RESUBMITTED"
        />
        <KpiCard
          label="Waiting for Editor"
          value={k?.changesRequested ?? '—'}
          hint="Change requests sent"
          tone={(k?.changesRequested ?? 0) > 0 ? 'amber' : 'default'}
          href="/platform-admin/reviews?status=CHANGES_REQUESTED"
        />
        <KpiCard
          label="Accepted This Month"
          value={k?.approvedThisMonth ?? '—'}
          tone="emerald"
          href="/platform-admin/reviews?status=APPROVED"
        />
        <KpiCard
          label="Late Requests"
          value={k?.overdueReviews ?? '—'}
          tone={(k?.overdueReviews ?? 0) > 0 ? 'red' : 'default'}
          href="/platform-admin/reviews?overdue=true"
        />
        <KpiCard
          label="Alerts"
          value={k?.criticalAlerts ?? '—'}
          tone={(k?.criticalAlerts ?? 0) > 0 ? 'red' : 'emerald'}
          href="/platform-admin/assignments?status=UNASSIGNED"
        />
        <KpiCard
          label="Messages"
          value={k?.unreadDiscussions ?? '—'}
          hint="Unread replies"
          href="/platform-admin/messages"
        />
      </div>

      {/* Governance Alerts Banner */}
      {(data?.alerts.length ?? 0) > 0 && (
        <section className="mb-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {data!.alerts.map((al) => (
            <Link
              key={al.label}
              href={al.href}
              className={`flex items-start gap-3 rounded-lg border p-3.5 text-xs transition hover:shadow-sm ${
                al.severity === 'CRITICAL'
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              {al.severity === 'CRITICAL' ? (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              )}
              <div className="min-w-0">
                <div className="font-bold">{al.label}</div>
                <div className="truncate opacity-85">{al.detail}</div>
              </div>
            </Link>
          ))}
        </section>
      )}

      {/* Priority Review Queue + Changes Requested */}
      <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-lg border border-border-hairline bg-white lg:col-span-2">
          <div className="flex items-center justify-between border-b border-border-hairline px-4 py-3 sm:px-5">
            <h2 className="text-sm font-bold text-navy-900">Changes Submitted by Chief Editors</h2>
            <Link href="/platform-admin/reviews?status=RESUBMITTED" className="inline-flex items-center gap-1 text-xs font-semibold text-navy-900 hover:underline">
              See All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="divide-y divide-border-hairline text-xs">
            {(data?.priorityQueue ?? []).map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[10px] font-bold text-gold-700">
                    {r.referenceCode} · {r.journal.acronym} · v{r.currentVersion}
                  </div>
                  <div className="truncate font-semibold text-navy-900">{r.resourceTitle}</div>
                  {r.latestSubmission?.changeSummary && (
                    <div className="mt-0.5 truncate text-[11px] text-sky-900">
                      <strong>Submitted:</strong> {r.latestSubmission.changeSummary}
                    </div>
                  )}
                  <div className="text-[11px] text-ink-muted">
                    By {r.submittedBy?.fullName || 'Chief Editor'} · {formatDateOnly(r.submittedAt)}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    r.status === 'RESUBMITTED' ? 'bg-sky-100 text-sky-900' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {r.status === 'RESUBMITTED' ? 'CHANGES SUBMITTED' : r.status.replace(/_/g, ' ')}
                  </span>
                  <Link href={`/platform-admin/reviews/${r.id}`} className="rounded bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-white">
                    Check
                  </Link>
                </div>
              </div>
            ))}
            {(data?.priorityQueue.length ?? 0) === 0 && (
              <p className="px-5 py-10 text-center text-xs text-ink-muted">
                Nothing to check right now.
              </p>
            )}
          </div>
        </section>

        <section className="rounded-lg border border-border-hairline bg-white">
          <div className="flex items-center justify-between border-b border-border-hairline px-5 py-3">
            <h2 className="text-sm font-bold text-navy-900">Changes Requested</h2>
            <Link href="/platform-admin/messages" className="inline-flex items-center gap-1 text-[11px] font-semibold text-navy-900 hover:underline">
              <MessageSquare className="h-3 w-3" /> Messages
            </Link>
          </div>
          <div className="divide-y divide-border-hairline text-xs">
            {(data?.changesRequested ?? []).map((r) => (
              <Link key={r.id} href={`/platform-admin/reviews/${r.id}`} className="block px-5 py-3 hover:bg-slate-50">
                <div className="font-mono text-[10px] font-bold text-orange-700">{r.referenceCode} · {r.journal.acronym}</div>
                <div className="font-semibold text-navy-900">{r.resourceTitle}</div>
                <div className="text-[11px] text-ink-muted">
                  Awaiting {r.submittedBy?.fullName || 'Chief Editor'} {r.deadline ? `· Due ${formatDateOnly(r.deadline)}` : ''}
                </div>
              </Link>
            ))}
            {(data?.changesRequested.length ?? 0) === 0 && (
              <p className="px-5 py-10 text-center text-xs text-ink-muted">No open correction requests.</p>
            )}
          </div>
        </section>
      </div>

      {/* Journal Health + Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-border-hairline bg-white">
          <div className="flex items-center justify-between border-b border-border-hairline px-5 py-3">
            <h2 className="text-sm font-bold text-navy-900">Journal Health Overview</h2>
            <Link href="/platform-admin/journal-monitoring" className="text-[11px] font-semibold text-navy-900 hover:underline">
              Monitor Sites →
            </Link>
          </div>
          <div className="divide-y divide-border-hairline text-xs max-h-96 overflow-y-auto">
            {(data?.journalHealth ?? []).map((j) => (
              <div key={j.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-navy-900">{j.acronym}</span>
                    <span className="truncate text-slate-700">{j.name}</span>
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    {j.hasChiefEditor ? `CE: ${j.chiefEditors[0].fullName}` : 'Unassigned Chief Editor'} ·{' '}
                    {j._count.volumes} vol · {j._count.issues} iss · {j._count.articles} art
                  </div>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${j.hasChiefEditor ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {j.hasChiefEditor ? j.status : 'NO CE'}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-lg border border-border-hairline bg-white">
          <div className="flex items-center justify-between border-b border-border-hairline px-5 py-3">
            <h2 className="text-sm font-bold text-navy-900">Recent Editorial Activity</h2>
            <Link href="/platform-admin/activity" className="text-[11px] font-semibold text-navy-900 hover:underline">
              Full Timeline →
            </Link>
          </div>
          <div className="divide-y divide-border-hairline text-xs max-h-96 overflow-y-auto">
            {(data?.recentActivity ?? []).map((a) => (
              <div key={a.id} className="px-5 py-2.5">
                <div className="font-semibold text-navy-900">
                  {a.journal?.acronym ? `[${a.journal.acronym}] ` : ''}{a.summary}
                </div>
                <div className="text-[11px] text-ink-muted">
                  {a.actorEmail || 'System'} · {formatDateTime(a.createdAt)}
                </div>
              </div>
            ))}
            {(data?.recentActivity.length ?? 0) === 0 && (
              <p className="px-5 py-10 text-center text-xs text-ink-muted">
                Editorial actions across all journals will appear here automatically.
              </p>
            )}
          </div>
        </section>
      </div>
    </DashboardShell>
  );
}
