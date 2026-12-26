'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MANUSCRIPT_STATUS_LABELS, type ManuscriptStatus } from '@ijfma/shared-types';
import { DashboardShell } from '@/components/DashboardShell';
import { KpiCard, StatusBreakdownList, TrendBarChart } from '@/components/AnalyticsCharts';
import { JournalPagesManager, type JournalPageRecord } from '@/components/JournalPagesManager';
import { EditorialTasksPanel } from '@/components/EditorialTasksPanel';
import { JournalNavigationBuilder } from '@/components/JournalNavigationBuilder';
import { apiRequest, ApiError, formatDateOnly } from '@/lib/api';

interface FeedbackReviewItem {
  id: string;
  referenceCode: string;
  journal: { id: string; name: string; acronym: string };
  resourceType: string;
  resourceId: string;
  resourceTitle: string;
  currentVersion: number;
  status: string;
  priority: string;
  deadline: string | null;
  decisionReason: string | null;
  updatedAt: string;
  comments: Array<{
    id: string;
    fieldPath: string | null;
    body: string;
    authorRole: string;
    authorName: string;
    isResolved: boolean;
    createdAt: string;
  }>;
}

interface JournalAnalyticsPayload {
  journal: { id: string; name: string; acronym: string; status: string };
  kpis: {
    totalManuscripts: number;
    underReview: number;
    decisionPending: number;
    revisionRequested: number;
    accepted: number;
    rejected: number;
    publishedArticles: number;
    teamMembers: number;
    activeReviews: number;
    overdueReviews: number;
    avgReviewTurnaroundDays: number | null;
    avgTimeToFirstDecisionDays: number | null;
  };
  submissionsTrend: Array<{ month: string; count: number }>;
  statusDistribution: Array<{ status: string; count: number }>;
}

interface ManuscriptRow {
  id: string;
  manuscriptNumber: string;
  title: string;
  status: ManuscriptStatus;
  journal: { id: string; acronym: string; name: string };
  author: { fullName: string; email: string };
  assignedEditor: { id: string; fullName: string } | null;
  reviewerCount: number;
  submittedReviews: number;
}

interface JournalOption {
  id: string;
  name: string;
  acronym: string;
  slug?: string;
  isPublic?: boolean;
}

interface TeamMember {
  assignmentId: string;
  userId: string;
  roleName: string | null;
  designation: string | null;
  status: string;
  isActive: boolean;
  appointmentStart: string | null;
  appointmentEnd: string | null;
  permissionsOverride: Record<string, boolean> | null;
  user: { fullName: string; email: string; institution: string | null };
}

interface OperationalProfile {
  id: string;
  name: string;
  acronym: string;
  issnPrint: string | null;
  issnOnline: string | null;
  status: string;
  shortDescription: string | null;
  fullDescription: string | null;
  aims: string | null;
  scope: string | null;
  editorialEmail: string | null;
  contactInfo: string | null;
  submissionInstructions: string | null;
  submissionNotice: string | null;
}

interface ReviewerPoolItem {
  id: string;
  fullName: string;
  email: string;
  institution: string | null;
  country: string | null;
  researchInterests: string[];
  activeWorkload: number;
  maxActiveReviews: number;
}

const DESIGNATIONS = [
  'Associate Editor',
  'Section Editor',
  'Managing Editor',
  'Editorial Board Member',
  'Guest Editor',
  'Special Issue Editor',
];

const DELEGATION_FLAGS: Array<{ key: string; label: string }> = [
  { key: 'canViewAllManuscripts', label: 'View all journal manuscripts' },
  { key: 'canScreenManuscripts', label: 'Screen manuscripts' },
  { key: 'canInviteReviewers', label: 'Invite & assign reviewers' },
  { key: 'canViewReviewReports', label: 'View reviewer reports' },
  { key: 'canSubmitRecommendations', label: 'Submit recommendations' },
  { key: 'canIssueFinalDecisions', label: 'Issue final decisions' },
];

function ChiefEditorWorkspaceInner() {
  const searchParams = useSearchParams();
  type CeTab = 'tasks' | 'manuscripts' | 'board' | 'profile' | 'pages' | 'navigation' | 'reviewers' | 'analytics' | 'feedback';
  const ALL_TABS: CeTab[] = ['tasks', 'manuscripts', 'board', 'profile', 'pages', 'navigation', 'reviewers', 'analytics', 'feedback'];
  const initialTab = (searchParams.get('tab') || 'manuscripts') as CeTab;
  const [tab, setTab] = useState<CeTab>(ALL_TABS.includes(initialTab) ? initialTab : 'manuscripts');
  const [journalAnalytics, setJournalAnalytics] = useState<JournalAnalyticsPayload | null>(null);
  const [feedbackItems, setFeedbackItems] = useState<FeedbackReviewItem[]>([]);
  const [journalPages, setJournalPages] = useState<JournalPageRecord[]>([]);
  const [journalHeadings, setJournalHeadings] = useState<Array<{ id: string; label: string }>>([]);
  const [navMenuMap, setNavMenuMap] = useState<Record<string, string>>({});
  const [selectedJournalMeta, setSelectedJournalMeta] = useState<{ slug: string; acronym: string; isPublic: boolean } | null>(null);
  const [journals, setJournals] = useState<JournalOption[]>([]);
  const [selectedJournalId, setSelectedJournalId] = useState('');
  const [manuscripts, setManuscripts] = useState<ManuscriptRow[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [pool, setPool] = useState<ReviewerPoolItem[]>([]);
  const [poolQuery, setPoolQuery] = useState('');
  const [profile, setProfile] = useState<OperationalProfile | null>(null);
  const [overview, setOverview] = useState<{ totalManuscripts: number; underReview: number; decisionPending: number } | null>(null);

  // Invite board member form
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invDesignation, setInvDesignation] = useState('Associate Editor');
  const [invStart, setInvStart] = useState('');
  const [invEnd, setInvEnd] = useState('');
  const [invPerms, setInvPerms] = useState<Record<string, boolean>>({
    canViewAllManuscripts: false,
    canScreenManuscripts: true,
    canInviteReviewers: true,
    canViewReviewReports: true,
    canSubmitRecommendations: true,
    canIssueFinalDecisions: false,
  });
  const [revInvName, setRevInvName] = useState('');
  const [revInvEmail, setRevInvEmail] = useState('');
  const [revInvExpertise, setRevInvExpertise] = useState('');
  const [revInvMessage, setRevInvMessage] = useState('');
  const [boardTaskTargetId, setBoardTaskTargetId] = useState<string>('');
  const [reviewerTaskTargetId, setReviewerTaskTargetId] = useState<string>('');
  const [boardWorkload, setBoardWorkload] = useState<Record<string, { open: number; done: number }>>({});

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadJournals = useCallback(async () => {
    try {
      const ws = await apiRequest<{
        journalAssignments: Array<{ journalId: string; journal: JournalOption }>;
      }>('/auth/workspaces');
      let list = ws.journalAssignments.map((a) => a.journal);
      if (list.length === 0) {
        // Super Admin oversight fallback
        const all = await apiRequest<{ data: JournalOption[] }>('/admin/journals').catch(() => ({ data: [] }));
        list = all.data;
      }
      setJournals(list);
      if (!selectedJournalId && list[0]) setSelectedJournalId(list[0].id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load assigned journals.');
    }
  }, [selectedJournalId]);

  const loadJournalData = useCallback(async (jId: string) => {
    if (!jId) return;
    try {
      const qs = `?journalId=${encodeURIComponent(jId)}`;
      const [ov, ms, tm, pr, pl] = await Promise.all([
        apiRequest<{ totalManuscripts: number; underReview: number; decisionPending: number }>(`/editorial/overview${qs}`),
        apiRequest<{ data: ManuscriptRow[] }>(`/editorial/manuscripts${qs}`),
        apiRequest<{ data: TeamMember[] }>(`/editorial/journals/${jId}/team`),
        apiRequest<OperationalProfile>(`/editorial/journals/${jId}/operational-profile`).catch(() => null),
        apiRequest<{ data: ReviewerPoolItem[] }>(`/editorial/reviewers/pool${qs}${poolQuery ? `&q=${encodeURIComponent(poolQuery)}` : ''}`),
      ]);
      setOverview(ov);
      setManuscripts(ms.data);
      setTeam(tm.data);
      setProfile(pr);
      setPool(pl.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load journal workspace.');
    }
  }, [poolQuery]);

  useEffect(() => {
    void loadJournals();
  }, [loadJournals]);

  const loadJournalSetup = useCallback(async (jId: string) => {
    if (!jId) return;
    try {
      const [jDetail, pRes, nRes] = await Promise.all([
        apiRequest<{ slug: string; acronym: string; isPublic: boolean }>(`/admin/journals/${jId}`),
        apiRequest<{ data: JournalPageRecord[] }>(`/admin/journals/${jId}/pages`),
        apiRequest<{ data: Array<{ id: string; label: string; parentId: string | null; itemType: string; pageSlug: string | null }> }>(`/admin/journals/${jId}/navigation`),
      ]);
      setSelectedJournalMeta(jDetail);
      setJournalPages(pRes.data || []);
      const navRows = nRes.data || [];
      const topHeadings = navRows.filter((n) => !n.parentId).map((n) => ({ id: n.id, label: n.label }));
      setJournalHeadings(topHeadings);
      const headingLabelById = new Map(topHeadings.map((h) => [h.id, h.label]));
      const nextMap: Record<string, string> = {};
      for (const n of navRows) {
        if (n.itemType === 'PAGE' && n.pageSlug && n.parentId && headingLabelById.has(n.parentId)) {
          nextMap[n.pageSlug] = headingLabelById.get(n.parentId)!;
        }
      }
      setNavMenuMap(nextMap);
    } catch {
      // non-fatal if journal setup isn't available
    }
  }, []);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && ['tasks', 'manuscripts', 'board', 'profile', 'pages', 'navigation', 'reviewers', 'analytics', 'feedback'].includes(t)) {
      setTab(t as CeTab);
    }
  }, [searchParams]);

  useEffect(() => {
    if (selectedJournalId) {
      void loadJournalData(selectedJournalId);
      void loadJournalSetup(selectedJournalId);
    }
  }, [selectedJournalId, loadJournalData, loadJournalSetup]);

  useEffect(() => {
    if (!selectedJournalId) return;
    void apiRequest<JournalAnalyticsPayload>(`/journals/${selectedJournalId}/analytics`)
      .then((res) => setJournalAnalytics(res))
      .catch(() => setJournalAnalytics(null));
    void apiRequest<{ data: FeedbackReviewItem[] }>(
      `/supervisory/feedback?journalId=${encodeURIComponent(selectedJournalId)}`,
    )
      .then((res) => setFeedbackItems(res.data))
      .catch(() => setFeedbackItems([]));
  }, [selectedJournalId]);

  async function inviteBoardMember(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedJournalId) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ emailSent: boolean }>('/editorial/invitations', {
        method: 'POST',
        body: JSON.stringify({
          email: invEmail.trim().toLowerCase(),
          fullName: invName.trim(),
          roleName: 'EDITORIAL_BOARD',
          designation: invDesignation,
          journalId: selectedJournalId,
          appointmentStart: invStart || undefined,
          appointmentEnd: invEnd || undefined,
          permissionsOverride: invPerms,
        }),
      });
      setNotice(
        res.emailSent
          ? `Invited ${invName} as ${invDesignation}.`
          : `Appointment created for ${invName} (check SMTP delivery logs).`,
      );
      setInvName('');
      setInvEmail('');
      setInvStart('');
      setInvEnd('');
      await loadJournalData(selectedJournalId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invitation failed.');
    }
  }

  async function toggleMemberPermission(m: TeamMember, key: string) {
    if (!selectedJournalId) return;
    const current = m.permissionsOverride ?? {};
    const next = { ...current, [key]: !current[key] };
    setError(null);
    try {
      await apiRequest(`/editorial/journals/${selectedJournalId}/members/${m.userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ permissionsOverride: next }),
      });
      setNotice(`Updated permissions for ${m.user.fullName}.`);
      await loadJournalData(selectedJournalId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Permission update failed.');
    }
  }

  async function inviteReviewer(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedJournalId) return;
    setError(null);
    setNotice(null);
    try {
      const expertise = revInvExpertise
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiRequest<{ emailSent: boolean }>('/editorial/invitations', {
        method: 'POST',
        body: JSON.stringify({
          email: revInvEmail.trim().toLowerCase(),
          fullName: revInvName.trim(),
          roleName: 'REVIEWER',
          expertise,
          journalId: selectedJournalId,
          message: revInvMessage.trim() || undefined,
        }),
      });
      setNotice(
        res.emailSent
          ? `Reviewer invitation sent to ${revInvName}.`
          : `Reviewer invitation created for ${revInvName} (check SMTP delivery logs).`,
      );
      setRevInvName('');
      setRevInvEmail('');
      setRevInvExpertise('');
      setRevInvMessage('');
      await loadJournalData(selectedJournalId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Reviewer invitation failed.');
    }
  }

  async function assignManuscriptTo(manuscriptId: string, editorId: string) {
    if (!editorId) return;
    setError(null);
    try {
      await apiRequest(`/editorial/manuscripts/${manuscriptId}/assign-editor`, {
        method: 'POST',
        body: JSON.stringify({ editorId }),
      });
      setNotice('Manuscript assigned.');
      await loadJournalData(selectedJournalId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Assignment failed.');
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedJournalId || !profile) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/editorial/journals/${selectedJournalId}/operational-profile`, {
        method: 'PATCH',
        body: JSON.stringify({
          shortDescription: profile.shortDescription || null,
          fullDescription: profile.fullDescription || null,
          aims: profile.aims || null,
          scope: profile.scope || null,
          editorialEmail: profile.editorialEmail || null,
          contactInfo: profile.contactInfo || null,
          submissionInstructions: profile.submissionInstructions || null,
          submissionNotice: profile.submissionNotice || null,
        }),
      });
      setNotice('Journal operational profile updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save journal profile.');
    }
  }

  return (
    <DashboardShell
      title="Chief Editor Governance"
      breadcrumb="Level 2 · Journal Administration"
      actions={
        journals.length > 0 ? (
          <select
            value={selectedJournalId}
            onChange={(e) => setSelectedJournalId(e.target.value)}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900"
          >
            {journals.map((j) => (
              <option key={j.id} value={j.id}>{j.acronym} — {j.name}</option>
            ))}
          </select>
        ) : undefined
      }
    >
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded border border-border-hairline bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-ink-muted">Total Submissions</div>
          <div className="mt-1 text-2xl font-bold text-navy-900">{overview?.totalManuscripts ?? 0}</div>
        </div>
        <div className="rounded border border-border-hairline bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-ink-muted">Under Review</div>
          <div className="mt-1 text-2xl font-bold text-navy-900">{overview?.underReview ?? 0}</div>
        </div>
        <div className="rounded border border-border-hairline bg-white p-4">
          <div className="text-[11px] font-semibold uppercase text-ink-muted">Pending Decisions</div>
          <div className="mt-1 text-2xl font-bold text-gold-600">{overview?.decisionPending ?? 0}</div>
        </div>
      </div>

      <div className="mb-5 flex flex-nowrap gap-2 overflow-x-auto border-b border-border-hairline pb-3 sm:flex-wrap">
        {[
          { k: 'tasks', l: 'Tasks' },
          { k: 'manuscripts', l: `Papers (${manuscripts.length})` },
          { k: 'pages', l: `Pages (${journalPages.length})` },
          { k: 'navigation', l: 'Menu' },
          { k: 'profile', l: 'Journal Info' },
          { k: 'board', l: `Team (${team.filter((m) => m.roleName !== 'REVIEWER').length})` },
          { k: 'reviewers', l: `Reviewers (${pool.length})` },
          { k: 'feedback', l: `Change Requests (${feedbackItems.length})` },
          { k: 'analytics', l: 'Stats' },
        ].map((t) => (
          <button
            key={t.k}
            type="button"
            onClick={() => setTab(t.k as typeof tab)}
            className={`shrink-0 rounded px-3.5 py-2 text-xs font-semibold ${tab === t.k ? 'bg-navy-900 text-white' : 'border border-border-hairline bg-white text-navy-900'}`}
          >
            {t.l}
          </button>
        ))}
      </div>

      {tab === 'tasks' && selectedJournalId && (
        <EditorialTasksPanel
          journalId={selectedJournalId}
          scope="board"
          preselectedUserId={boardTaskTargetId}
          onTasksChanged={(wl) => {
            const next: Record<string, { open: number; done: number }> = {};
            for (const m of wl) next[m.userId] = { open: m.todo + m.inProgress, done: m.done };
            setBoardWorkload(next);
          }}
        />
      )}

      {tab === 'manuscripts' && (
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
      )}

      {tab === 'board' && (
        <div className="space-y-6">
          <form onSubmit={inviteBoardMember} className="space-y-4 rounded border border-border-hairline bg-white p-5">
            <h2 className="text-sm font-bold text-navy-900">Appoint / Invite Editorial Board Member</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <input required placeholder="Full Name *" value={invName} onChange={(e) => setInvName(e.target.value)} className="rounded border border-slate-300 px-3 py-2 text-xs" />
              <input required type="email" placeholder="Professional Email *" value={invEmail} onChange={(e) => setInvEmail(e.target.value)} className="rounded border border-slate-300 px-3 py-2 text-xs" />
              <select value={invDesignation} onChange={(e) => setInvDesignation(e.target.value)} className="rounded border border-slate-300 px-3 py-2 text-xs">
                {DESIGNATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <input type="date" value={invStart} onChange={(e) => setInvStart(e.target.value)} title="Appointment start" className="rounded border border-slate-300 px-3 py-2 text-xs" />
              <input type="date" value={invEnd} onChange={(e) => setInvEnd(e.target.value)} title="Appointment end" className="rounded border border-slate-300 px-3 py-2 text-xs" />
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              {DELEGATION_FLAGS.map((f) => (
                <label key={f.key} className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                  <input
                    type="checkbox"
                    checked={Boolean(invPerms[f.key])}
                    onChange={(e) => setInvPerms({ ...invPerms, [f.key]: e.target.checked })}
                  />
                  {f.label}
                </label>
              ))}
            </div>
            <button type="submit" className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">
              Send Editorial Board Appointment
            </button>
          </form>

          <div className="space-y-3">
            {team
              .filter((m) => m.roleName !== 'REVIEWER')
              .map((m) => {
                const wl = boardWorkload[m.userId];
                return (
                  <div key={m.assignmentId} className="rounded border border-border-hairline bg-white p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-sm text-navy-900">{m.user.fullName}</strong>{' '}
                        <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-900">
                          {m.designation || (m.roleName || '').replace(/_/g, ' ')}
                        </span>
                        {wl && (
                          <span className="ml-2 text-[11px] font-semibold text-slate-600">
                            · {wl.open} open / {wl.done} done tasks
                          </span>
                        )}
                        <div className="mt-0.5 text-ink-muted">
                          {m.user.email} · {m.status}
                          {m.appointmentStart ? ` · Start ${formatDateOnly(m.appointmentStart)}` : ''}
                          {m.appointmentEnd ? ` · End ${formatDateOnly(m.appointmentEnd)}` : ''}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setBoardTaskTargetId(m.userId);
                            setTab('tasks');
                          }}
                          className="rounded bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-navy-800"
                        >
                          + Assign Task
                        </button>
                        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          m.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-800'
                            : m.status === 'SUSPENDED'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-slate-200 text-slate-700'
                        }`}>
                          {m.status}
                        </span>
                      </div>
                    </div>
                    {m.roleName !== 'CHIEF_EDITOR' && (
                      <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                        {DELEGATION_FLAGS.map((f) => {
                          const active = Boolean(m.permissionsOverride?.[f.key]);
                          return (
                            <button
                              key={f.key}
                              type="button"
                              onClick={() => void toggleMemberPermission(m, f.key)}
                              className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                                active
                                  ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                                  : 'border-slate-200 bg-white text-ink-muted'
                              }`}
                            >
                              {active ? '✓ ' : '+ '}
                              {f.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            {team.filter((m) => m.roleName !== 'REVIEWER').length === 0 && (
              <div className="rounded border border-border-hairline bg-white p-6 text-center text-xs text-ink-muted">
                No editorial board members appointed yet.
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'profile' && profile && (
        <form onSubmit={saveProfile} className="space-y-4 rounded border border-border-hairline bg-white p-6 text-xs">
          <div className="rounded border border-slate-200 bg-slate-50 p-3 text-slate-700">
            <strong>Protected platform fields (Super Admin only):</strong>{' '}
            {profile.name} ({profile.acronym}) · Status: {profile.status} · ISSN: {profile.issnPrint || '—'} / {profile.issnOnline || '—'}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block font-semibold">Editorial Email</label>
              <input type="email" value={profile.editorialEmail || ''} onChange={(e) => setProfile({ ...profile, editorialEmail: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block font-semibold">Submission Notice</label>
              <input value={profile.submissionNotice || ''} onChange={(e) => setProfile({ ...profile, submissionNotice: e.target.value })} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold">Short Description</label>
              <textarea rows={2} value={profile.shortDescription || ''} onChange={(e) => setProfile({ ...profile, shortDescription: e.target.value })} className="mt-1 w-full rounded border border-slate-300 p-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold">Aims</label>
              <textarea rows={3} value={profile.aims || ''} onChange={(e) => setProfile({ ...profile, aims: e.target.value })} className="mt-1 w-full rounded border border-slate-300 p-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold">Scope &amp; Objectives</label>
              <textarea rows={4} value={profile.scope || ''} onChange={(e) => setProfile({ ...profile, scope: e.target.value })} className="mt-1 w-full rounded border border-slate-300 p-2 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold">Submission Instructions</label>
              <textarea rows={3} value={profile.submissionInstructions || ''} onChange={(e) => setProfile({ ...profile, submissionInstructions: e.target.value })} className="mt-1 w-full rounded border border-slate-300 p-2 text-sm" />
            </div>
          </div>
          <button type="submit" className="rounded bg-navy-900 px-4 py-2 font-semibold text-white">
            Save Permitted Journal Profile
          </button>
        </form>
      )}

      {tab === 'reviewers' && (
        <div className="space-y-6">
          {/* Add / Invite Reviewer */}
          <form onSubmit={inviteReviewer} className="space-y-3 rounded-lg border border-border-hairline bg-white p-4 sm:p-5">
            <h2 className="text-sm font-bold text-navy-900">Add / Invite Reviewer</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                required
                placeholder="Full Name *"
                value={revInvName}
                onChange={(e) => setRevInvName(e.target.value)}
                className="rounded border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                required
                type="email"
                placeholder="Reviewer Email *"
                value={revInvEmail}
                onChange={(e) => setRevInvEmail(e.target.value)}
                className="rounded border border-slate-300 px-3 py-2 text-xs"
              />
              <input
                placeholder="Expertise (comma-separated)"
                value={revInvExpertise}
                onChange={(e) => setRevInvExpertise(e.target.value)}
                className="rounded border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <input
              placeholder="Short welcome note (optional)"
              value={revInvMessage}
              onChange={(e) => setRevInvMessage(e.target.value)}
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
                value={poolQuery}
                onChange={(e) => setPoolQuery(e.target.value)}
                placeholder="Search reviewers by name, institution, or expertise…"
                className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-xs sm:max-w-sm"
              />
            </div>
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
                          onClick={() => setReviewerTaskTargetId(r.id)}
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
          {selectedJournalId && (
            <div className="border-t border-border-hairline pt-6">
              <h2 className="mb-3 text-sm font-bold text-navy-900">Reviewer Tasks &amp; Assignments</h2>
              <EditorialTasksPanel
                journalId={selectedJournalId}
                scope="reviewer"
                preselectedUserId={reviewerTaskTargetId}
              />
            </div>
          )}
        </div>
      )}
      {tab === 'pages' && selectedJournalId && (
        <div className="space-y-3">
          <div className="rounded-md border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
            Setup your assigned journal&apos;s public pages, policies, and custom content here. Super Administrators preview these pages in read-only supervisory mode and can request changes in the <strong>Publisher Feedback</strong> tab.
          </div>
          <JournalPagesManager
            journalId={selectedJournalId}
            journalSlug={selectedJournalMeta?.slug || journals.find((j) => j.id === selectedJournalId)?.slug || ''}
            journalAcronym={selectedJournalMeta?.acronym || journals.find((j) => j.id === selectedJournalId)?.acronym || ''}
            journalIsPublic={selectedJournalMeta?.isPublic ?? false}
            pages={journalPages}
            headings={journalHeadings}
            navMenuMap={navMenuMap}
            onOpenNavigationTab={() => setTab('navigation')}
            onReload={async () => {
              await loadJournalSetup(selectedJournalId);
            }}
          />
        </div>
      )}

      {tab === 'navigation' && selectedJournalId && (
        <div className="space-y-3">
          <div className="rounded-md border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
            Organize your journal&apos;s main navigation headings and assign your published custom/policy pages under dropdowns.
          </div>
          <JournalNavigationBuilder
            journalId={selectedJournalId}
            journalSlug={selectedJournalMeta?.slug || journals.find((j) => j.id === selectedJournalId)?.slug || ''}
            journalAcronym={selectedJournalMeta?.acronym || journals.find((j) => j.id === selectedJournalId)?.acronym || ''}
            pages={journalPages}
            onChanged={async () => {
              await loadJournalSetup(selectedJournalId);
            }}
          />
        </div>
      )}

      {tab === 'feedback' && (
        <div className="space-y-4">
          <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
            Track publisher supervisory reviews, requested changes, approval decisions, and comments for this journal. Open any item to reply or inspect version differences.
          </div>
          <div className="space-y-3">
            {feedbackItems.map((fb) => (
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
                      {fb.status === 'CHANGES_REQUESTED' ? 'Submit Changes' : 'Open'}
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
            {feedbackItems.length === 0 && (
              <div className="rounded-lg border border-border-hairline bg-white p-10 text-center text-xs text-ink-muted">
                No publisher supervisory reviews yet for this journal. Submit a volume, issue, or article from its management page to start review.
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <KpiCard label="Total Manuscripts" value={journalAnalytics?.kpis.totalManuscripts ?? 0} tone="navy" />
            <KpiCard label="Under Review" value={journalAnalytics?.kpis.underReview ?? 0} tone="navy" />
            <KpiCard label="Decision Pending" value={journalAnalytics?.kpis.decisionPending ?? 0} tone="amber" />
            <KpiCard label="Accepted" value={journalAnalytics?.kpis.accepted ?? 0} tone="emerald" />
            <KpiCard label="Published Articles" value={journalAnalytics?.kpis.publishedArticles ?? 0} tone="emerald" />
            <KpiCard label="Active Reviews" value={journalAnalytics?.kpis.activeReviews ?? 0} />
            <KpiCard label="Overdue Reviews" value={journalAnalytics?.kpis.overdueReviews ?? 0} tone={(journalAnalytics?.kpis.overdueReviews ?? 0) > 0 ? 'red' : 'default'} />
            <KpiCard label="Editorial Team" value={journalAnalytics?.kpis.teamMembers ?? 0} tone="navy" />
            <KpiCard
              label="Avg Review Turnaround"
              value={journalAnalytics?.kpis.avgReviewTurnaroundDays != null ? `${journalAnalytics.kpis.avgReviewTurnaroundDays}d` : 'N/A'}
            />
            <KpiCard
              label="Avg 1st Decision"
              value={journalAnalytics?.kpis.avgTimeToFirstDecisionDays != null ? `${journalAnalytics.kpis.avgTimeToFirstDecisionDays}d` : 'N/A'}
            />
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <section className="rounded-lg border border-border-hairline bg-white p-5 lg:col-span-2">
              <h2 className="mb-1 text-sm font-bold text-navy-900">Journal Submissions Trend</h2>
              <p className="mb-3 text-[11px] text-ink-muted">Scoped strictly to {journalAnalytics?.journal.acronym ?? 'selected journal'}</p>
              <TrendBarChart data={journalAnalytics?.submissionsTrend ?? []} />
            </section>
            <section className="rounded-lg border border-border-hairline bg-white p-5">
              <h2 className="mb-3 text-sm font-bold text-navy-900">Status Distribution</h2>
              <StatusBreakdownList data={journalAnalytics?.statusDistribution ?? []} />
            </section>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}

export default function ChiefEditorWorkspacePage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-ink-muted">Loading Chief Editor workspace…</div>}>
      <ChiefEditorWorkspaceInner />
    </Suspense>
  );
}
