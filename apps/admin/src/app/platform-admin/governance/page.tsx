'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { GitFork, Search, Table2 } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { KpiCard } from '@/components/AnalyticsCharts';
import { apiRequest, ApiError, formatDateOnly } from '@/lib/api';

interface GovernancePayload {
  summary: {
    totalJournals: number;
    unassignedJournals: number;
    activeChiefEditors: number;
    activeBoardMembers: number;
    activeReviewers: number;
  };
  directory: Array<{
    id: string;
    source: 'PLATFORM_ACCOUNT' | 'PUBLIC_BOARD';
    fullName: string;
    email: string | null;
    institution: string | null;
    country: string | null;
    roleName: string;
    designation: string | null;
    journalId: string;
    journalAcronym: string;
    journalName: string;
    status: string;
    appointmentStart: string | null;
    appointmentEnd: string | null;
  }>;
  orgTree: Array<{
    journal: { id: string; name: string; acronym: string; status: string };
    chiefEditors: Array<{ id: string; fullName: string; email: string; institution: string | null; designation: string }>;
    editorialBoard: Array<{ id: string; fullName: string; email: string | null; roleName: string; designation: string; source: string }>;
    reviewers: Array<{ id: string; fullName: string; email: string; institution: string | null; activeReviews: number; completedReviews: number }>;
  }>;
}

export default function EditorialGovernancePage() {
  const [data, setData] = useState<GovernancePayload | null>(null);
  const [view, setView] = useState<'tree' | 'directory'>('tree');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      if (roleFilter !== 'ALL') qs.set('role', roleFilter);
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      const res = await apiRequest<GovernancePayload>(
        `/platform/editorial-governance?${qs.toString()}`,
      );
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load editorial governance data.');
    }
  }, [query, roleFilter, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <DashboardShell
      title="Editorial Governance & Hierarchy"
      breadcrumb="Platform Governance · Directory"
      actions={
        <Link
          href="/platform-admin/assignments"
          className="rounded-md bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
        >
          Manage Chief Editors
        </Link>
      }
    >
      {error && <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard label="Total Journals" value={data?.summary.totalJournals ?? '—'} tone="navy" />
        <KpiCard label="Unassigned" value={data?.summary.unassignedJournals ?? '—'} tone={(data?.summary.unassignedJournals ?? 0) > 0 ? 'amber' : 'emerald'} href="/platform-admin/assignments?status=UNASSIGNED" />
        <KpiCard label="Active Chief Editors" value={data?.summary.activeChiefEditors ?? '—'} tone="navy" />
        <KpiCard label="Editorial Board" value={data?.summary.activeBoardMembers ?? '—'} tone="navy" />
        <KpiCard label="Active Reviewers" value={data?.summary.activeReviewers ?? '—'} tone="emerald" />
      </div>

      {/* View switcher + filters */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border-hairline bg-white p-3">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setView('tree')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${view === 'tree' ? 'bg-navy-900 text-white' : 'border border-border-hairline text-slate-700'}`}
          >
            <GitFork className="h-3.5 w-3.5" /> Org Tree
          </button>
          <button
            type="button"
            onClick={() => setView('directory')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${view === 'directory' ? 'bg-navy-900 text-white' : 'border border-border-hairline text-slate-700'}`}
          >
            <Table2 className="h-3.5 w-3.5" /> Global Directory ({data?.directory.length ?? 0})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, email, journal…"
              className="rounded-md border border-slate-200 py-1.5 pl-8 pr-3 text-xs"
            />
          </div>
          {view === 'directory' && (
            <>
              <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs">
                <option value="ALL">All Roles</option>
                <option value="CHIEF_EDITOR">Editor in Chief</option>
                <option value="EDITORIAL_BOARD">Editorial Board Member</option>
                <option value="REVIEWER">Reviewer</option>
              </select>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs">
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="REPLACED">Replaced</option>
                <option value="ENDED">Ended</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
            </>
          )}
        </div>
      </div>

      {view === 'tree' ? (
        <div className="space-y-4">
          <div className="rounded-lg border-2 border-navy-900 bg-navy-950 px-5 py-3 text-white">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-gold-400">Level 1 · Publisher Authority</p>
            <p className="text-sm font-bold">XIERF Academic Publishing — Super Administrators</p>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {(data?.orgTree ?? []).map((node) => (
              <div key={node.journal.id} className="rounded-lg border border-border-hairline bg-white p-4">
                <div className="flex items-start justify-between border-b border-border-hairline pb-2.5">
                  <div>
                    <span className="font-mono text-xs font-bold text-navy-900">{node.journal.acronym}</span>
                    <h3 className="text-sm font-bold text-navy-900">{node.journal.name}</h3>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                    {node.journal.status}
                  </span>
                </div>

                {/* Chief Editors */}
                <div className="mt-3 pl-3 border-l-2 border-gold-500">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-gold-700">Chief Editor</p>
                  {node.chiefEditors.length > 0 ? (
                    node.chiefEditors.map((ce) => (
                      <div key={ce.id} className="mt-1 text-xs">
                        <span className="font-semibold text-navy-900">{ce.fullName}</span>
                        <span className="text-ink-muted"> · {ce.email}</span>
                      </div>
                    ))
                  ) : (
                    <p className="mt-1 text-xs italic text-amber-700">
                      Unassigned — <Link href="/platform-admin/assignments" className="underline">Assign now</Link>
                    </p>
                  )}
                </div>

                {/* Editorial Board */}
                <div className="mt-3 pl-6 border-l-2 border-navy-800/30">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-navy-800">
                    Editorial Board &amp; Designations ({node.editorialBoard.length})
                  </p>
                  {node.editorialBoard.length > 0 ? (
                    <ul className="mt-1 space-y-0.5 text-xs text-slate-700">
                      {node.editorialBoard.slice(0, 6).map((b) => (
                        <li key={`${b.source}-${b.id}`}>
                          <span className="font-medium text-navy-900">{b.fullName}</span>{' '}
                          <span className="text-[11px] text-ink-muted">({b.designation})</span>
                        </li>
                      ))}
                      {node.editorialBoard.length > 6 && (
                        <li className="text-[11px] text-ink-muted">+{node.editorialBoard.length - 6} more</li>
                      )}
                    </ul>
                  ) : (
                    <p className="mt-0.5 text-[11px] text-ink-muted">No active board members yet.</p>
                  )}
                </div>

                {/* Reviewers */}
                <div className="mt-3 pl-9 border-l-2 border-emerald-600/30">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                    Active Reviewers ({node.reviewers.length})
                  </p>
                  {node.reviewers.length > 0 ? (
                    <p className="mt-0.5 text-[11px] text-slate-700">
                      {node.reviewers.map((r) => `${r.fullName} (${r.activeReviews} active / ${r.completedReviews} done)`).join(', ')}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-[11px] text-ink-muted">No reviewer assignments recorded yet.</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border-hairline bg-white">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-border-hairline bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
              <tr>
                <th className="px-4 py-3">Name &amp; Contact</th>
                <th className="px-3 py-3">Journal</th>
                <th className="px-3 py-3">Role / Designation</th>
                <th className="px-3 py-3">Source</th>
                <th className="px-3 py-3">Term</th>
                <th className="px-3 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {(data?.directory ?? []).map((row) => (
                <tr key={row.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-navy-900">{row.fullName}</div>
                    <div className="text-[11px] text-ink-muted">{row.email || 'No public email'} {row.institution ? `· ${row.institution}` : ''}</div>
                  </td>
                  <td className="px-3 py-3 font-mono font-bold text-navy-800">{row.journalAcronym}</td>
                  <td className="px-3 py-3">
                    <div className="font-medium text-navy-900">{row.designation || row.roleName}</div>
                    <div className="text-[10px] text-ink-muted">{row.roleName}</div>
                  </td>
                  <td className="px-3 py-3 text-[10px] font-semibold text-slate-600">{row.source === 'PLATFORM_ACCOUNT' ? 'Account' : 'Public Board'}</td>
                  <td className="px-3 py-3 text-[11px] text-ink-muted">
                    {formatDateOnly(row.appointmentStart)} {row.appointmentEnd ? `→ ${formatDateOnly(row.appointmentEnd)}` : ''}
                  </td>
                  <td className="px-3 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${row.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))}
              {(data?.directory ?? []).length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-xs text-ink-muted">
                    No personnel match your filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </DashboardShell>
  );
}
