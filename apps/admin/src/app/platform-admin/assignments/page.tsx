'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ArrowLeftRight,
  Clock,
  History,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { KpiCard } from '@/components/AnalyticsCharts';
import { apiRequest, ApiError, formatDateOnly } from '@/lib/api';

interface JournalRow {
  journal: {
    id: string;
    name: string;
    acronym: string;
    slug: string;
    status: string;
  };
  assignmentStatus: 'ASSIGNED' | 'INVITATION_PENDING' | 'SUSPENDED' | 'UNASSIGNED';
  activeChiefEditors: Array<{
    assignmentId: string;
    userId: string;
    fullName: string;
    email: string;
    institution: string | null;
    appointmentStart: string | null;
    appointmentEnd: string | null;
    notes: string | null;
  }>;
  pendingInvitations: Array<{
    id: string;
    email: string;
    fullName: string;
    expiresAt: string;
    resentCount: number;
    journalCount: number;
  }>;
  expiredInvitationCount: number;
  pastChiefCount: number;
  editorialTeamCount: number;
  publicBoardCount: number;
  manuscriptCount: number;
  publishedArticleCount: number;
}

interface Summary {
  totalJournals: number;
  assigned: number;
  unassigned: number;
  invitationPending: number;
  suspended: number;
  activeChiefEditors: number;
}

interface UserLookupItem {
  id: string;
  fullName: string;
  email: string;
  institution: string | null;
  roles: string[];
  activeJournals: Array<{ id: string; acronym: string; roleName: string | null }>;
}

interface HistoryPayload {
  journal: { id: string; name: string; acronym: string };
  assignments: Array<{
    id: string;
    fullName: string;
    email: string;
    roleName: string | null;
    designation: string | null;
    status: string;
    isActive: boolean;
    appointmentStart: string | null;
    appointmentEnd: string | null;
    replacedAt: string | null;
    revokedReason: string | null;
    notes: string | null;
  }>;
  invitations: Array<{
    id: string;
    email: string;
    fullName: string;
    roleName: string;
    status: string;
    expiresAt: string;
    revokedReason: string | null;
    resentCount: number;
    createdAt: string;
  }>;
}

const STATUS_BADGE: Record<string, string> = {
  ASSIGNED: 'bg-emerald-100 text-emerald-800',
  INVITATION_PENDING: 'bg-amber-100 text-amber-800',
  SUSPENDED: 'bg-red-100 text-red-800',
  UNASSIGNED: 'bg-slate-200 text-slate-700',
};

function AssignmentsInner() {
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get('status') || 'ALL';

  const [rows, setRows] = useState<JournalRow[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Appoint / Invite Modal
  const [showAppoint, setShowAppoint] = useState(false);
  const [appointStep, setAppointStep] = useState<'form' | 'confirm'>('form');
  const [userSearch, setUserSearch] = useState('');
  const [userMatches, setUserMatches] = useState<UserLookupItem[]>([]);
  const [appointMode, setAppointMode] = useState<'new' | 'existing'>('new');
  const [appointName, setAppointName] = useState('');
  const [appointEmail, setAppointEmail] = useState('');
  const [selectedJournalIds, setSelectedJournalIds] = useState<string[]>([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [allowCoChief, setAllowCoChief] = useState(false);
  const [message, setMessage] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Replace Chief Modal
  const [replaceTarget, setReplaceTarget] = useState<JournalRow | null>(null);
  const [replaceEmail, setReplaceEmail] = useState('');
  const [replaceName, setReplaceName] = useState('');
  const [replaceReason, setReplaceReason] = useState('');
  const [reassignMs, setReassignMs] = useState(true);
  const [replaceSubmitting, setReplaceSubmitting] = useState(false);

  // History Modal
  const [historyData, setHistoryData] = useState<HistoryPayload | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      if (statusFilter && statusFilter !== 'ALL') qs.set('status', statusFilter);
      const res = await apiRequest<{ summary: Summary; data: JournalRow[] }>(
        `/platform/journal-assignments?${qs.toString()}`,
      );
      setSummary(res.summary);
      setRows(res.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load journal assignments.');
    }
  }, [query, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!showAppoint || appointMode !== 'existing') return;
    const t = setTimeout(() => {
      void apiRequest<{ data: UserLookupItem[] }>(
        `/platform/users/lookup?q=${encodeURIComponent(userSearch.trim())}`,
      )
        .then((res) => setUserMatches(res.data))
        .catch(() => undefined);
    }, 220);
    return () => clearTimeout(t);
  }, [showAppoint, appointMode, userSearch]);

  const openAppoint = (presetJournalId?: string) => {
    setError(null);
    setNotice(null);
    setAppointStep('form');
    setAppointMode('new');
    setAppointName('');
    setAppointEmail('');
    setSelectedJournalIds(presetJournalId ? [presetJournalId] : []);
    setStartDate('');
    setEndDate('');
    setAllowCoChief(false);
    setMessage('');
    setNotes('');
    setShowAppoint(true);
  };

  const toggleJournal = (id: string) => {
    setSelectedJournalIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const submitAppoint = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        mode: string;
        emailSent: boolean;
        emailError?: string;
        journals: Array<{ acronym: string }>;
      }>('/platform/chief-editor-invitations', {
        method: 'POST',
        body: JSON.stringify({
          email: appointEmail.trim().toLowerCase(),
          fullName: appointName.trim(),
          journalIds: selectedJournalIds,
          appointmentStart: startDate || null,
          appointmentEnd: endDate || null,
          allowCoChief,
          assignExistingImmediately: appointMode === 'existing',
          message: message.trim() || null,
          notes: notes.trim() || null,
        }),
      });
      const list = res.journals.map((j) => j.acronym).join(', ');
      setNotice(
        res.mode === 'DIRECT_ASSIGNMENT'
          ? `Chief Editor appointed on ${list}.${res.emailSent ? ' Confirmation email sent.' : ''}`
          : res.emailSent
            ? `Invitation emailed to ${appointEmail} for ${list}.`
            : `Invitation created for ${list}, but email failed: ${res.emailError || 'SMTP error'}.`,
      );
      setShowAppoint(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to appoint Chief Editor.');
      setAppointStep('form');
    } finally {
      setSubmitting(false);
    }
  };

  const submitReplace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replaceTarget) return;
    setReplaceSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        mode: string;
        reassignedManuscripts: number;
        emailSent: boolean;
      }>(`/platform/journal-assignments/${replaceTarget.journal.id}/replace-chief`, {
        method: 'POST',
        body: JSON.stringify({
          newEmail: replaceEmail.trim().toLowerCase(),
          newFullName: replaceName.trim(),
          reason: replaceReason.trim(),
          reassignOpenManuscripts: reassignMs,
        }),
      });
      setNotice(
        res.mode === 'HANDOVER_IMMEDIATE'
          ? `Chief Editor replaced on ${replaceTarget.journal.acronym}. ${res.reassignedManuscripts} open manuscript(s) reassigned. Previous appointment preserved in history.`
          : `Outgoing Chief Editor ended and invitation sent to ${replaceEmail}.${res.emailSent ? '' : ' (SMTP unavailable)'}`,
      );
      setReplaceTarget(null);
      setReplaceEmail('');
      setReplaceName('');
      setReplaceReason('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to replace Chief Editor.');
    } finally {
      setReplaceSubmitting(false);
    }
  };

  const resendInvite = async (id: string) => {
    setError(null);
    try {
      const res = await apiRequest<{ emailSent: boolean }>(`/platform/invitations/${id}/resend`, {
        method: 'POST',
      });
      setNotice(res.emailSent ? 'Invitation resent with a fresh link.' : 'Link rotated, but SMTP failed.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to resend invitation.');
    }
  };

  const extendInvite = async (id: string) => {
    setError(null);
    try {
      await apiRequest(`/platform/invitations/${id}/extend`, {
        method: 'POST',
        body: JSON.stringify({ days: 7 }),
      });
      setNotice('Invitation extended by 7 days.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to extend invitation.');
    }
  };

  const revokeInvite = async (id: string) => {
    if (!window.confirm('Revoke this pending Chief Editor invitation?')) return;
    setError(null);
    try {
      await apiRequest(`/platform/invitations/${id}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Revoked via Journal Assignments console' }),
      });
      setNotice('Invitation revoked.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to revoke invitation.');
    }
  };

  const revokeAssignment = async (assignmentId: string, name: string, acronym: string) => {
    if (!window.confirm(`End ${name}'s Chief Editor access on ${acronym}? History will be preserved.`)) return;
    setError(null);
    try {
      await apiRequest(`/platform/journal-assignments/${assignmentId}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: 'Ended via Journal Assignments console' }),
      });
      setNotice(`Ended ${name}'s appointment on ${acronym}. Access revoked immediately.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to end appointment.');
    }
  };

  const openHistory = async (journalId: string) => {
    setError(null);
    try {
      const data = await apiRequest<HistoryPayload>(
        `/platform/journal-assignments/${journalId}/history`,
      );
      setHistoryData(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load appointment history.');
    }
  };

  return (
    <DashboardShell
      title="Journal Assignments & Chief Editors"
      breadcrumb="Platform Governance · Appointments"
      actions={
        <button
          type="button"
          onClick={() => openAppoint()}
          className="inline-flex items-center gap-1.5 rounded-md bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
        >
          <Plus className="h-3.5 w-3.5" /> Appoint / Invite Chief Editor
        </button>
      }
    >
      {error && <div role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</div>}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <KpiCard label="Total Journals" value={summary?.totalJournals ?? '—'} onClick={() => setStatusFilter('ALL')} tone="navy" />
        <KpiCard label="Assigned" value={summary?.assigned ?? '—'} onClick={() => setStatusFilter('ASSIGNED')} tone="emerald" />
        <KpiCard label="Unassigned" value={summary?.unassigned ?? '—'} onClick={() => setStatusFilter('UNASSIGNED')} tone={(summary?.unassigned ?? 0) > 0 ? 'amber' : 'default'} />
        <KpiCard label="Pending Invites" value={summary?.invitationPending ?? '—'} onClick={() => setStatusFilter('INVITATION_PENDING')} tone="amber" />
        <KpiCard label="Active Chief Editors" value={summary?.activeChiefEditors ?? '—'} tone="navy" />
      </div>

      {/* Filters */}
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-border-hairline bg-white p-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search journal name or code…"
            className="w-full rounded-md border border-slate-200 py-1.5 pl-8 pr-3 text-xs focus:border-navy-900 focus:outline-none"
          />
        </div>
        {['ALL', 'ASSIGNED', 'UNASSIGNED', 'INVITATION_PENDING', 'SUSPENDED'].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-md px-3 py-1.5 text-[11px] font-semibold ${
              statusFilter === st
                ? 'bg-navy-900 text-white'
                : 'border border-border-hairline bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {st.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      {/* Main Assignments Table */}
      <div className="overflow-x-auto rounded-lg border border-border-hairline bg-white">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead className="border-b border-border-hairline bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
            <tr>
              <th className="px-4 py-3">Journal</th>
              <th className="px-3 py-3">Code</th>
              <th className="px-4 py-3">Chief Editor / Pending</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3 text-center">Editorial Team</th>
              <th className="px-3 py-3 text-center">Manuscripts</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {rows.map((r) => (
              <tr key={r.journal.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-3">
                  <div className="font-semibold text-navy-900">{r.journal.name}</div>
                  <div className="text-[11px] text-ink-muted">Journal status: {r.journal.status}</div>
                </td>
                <td className="px-3 py-3 font-mono font-bold text-navy-800">{r.journal.acronym}</td>
                <td className="px-4 py-3">
                  {r.activeChiefEditors.map((ce) => (
                    <div key={ce.assignmentId} className="mb-1 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-navy-900">{ce.fullName}</div>
                        <div className="text-[11px] text-ink-muted">{ce.email}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void revokeAssignment(ce.assignmentId, ce.fullName, r.journal.acronym)}
                        title="End appointment"
                        className="rounded p-1 text-red-500 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {r.pendingInvitations.map((inv) => (
                    <div key={inv.id} className="mt-1 rounded border border-amber-200 bg-amber-50 p-2 text-[11px]">
                      <div className="font-semibold text-amber-900">
                        Invited: {inv.fullName} {inv.journalCount > 1 ? `(${inv.journalCount} journals)` : ''}
                      </div>
                      <div className="text-amber-800">{inv.email} · expires {formatDateOnly(inv.expiresAt)}</div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <button type="button" onClick={() => void resendInvite(inv.id)} className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 font-semibold text-navy-900 ring-1 ring-amber-300 hover:bg-amber-100">
                          <RefreshCw className="h-3 w-3" /> Resend
                        </button>
                        <button type="button" onClick={() => void extendInvite(inv.id)} className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 font-semibold text-navy-900 ring-1 ring-amber-300 hover:bg-amber-100">
                          <Clock className="h-3 w-3" /> +7d
                        </button>
                        <button type="button" onClick={() => void revokeInvite(inv.id)} className="rounded bg-white px-2 py-0.5 font-semibold text-red-700 ring-1 ring-red-200 hover:bg-red-50">
                          Revoke
                        </button>
                      </div>
                    </div>
                  ))}
                  {r.activeChiefEditors.length === 0 && r.pendingInvitations.length === 0 && (
                    <span className="italic text-ink-muted">No Chief Editor assigned</span>
                  )}
                </td>
                <td className="px-3 py-3">
                  <span className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${STATUS_BADGE[r.assignmentStatus]}`}>
                    {r.assignmentStatus.replace(/_/g, ' ')}
                  </span>
                </td>
                <td className="px-3 py-3 text-center">
                  <span className="font-semibold text-navy-900">{r.editorialTeamCount}</span>
                  <span className="block text-[10px] text-ink-muted">{r.publicBoardCount} public</span>
                </td>
                <td className="px-3 py-3 text-center">
                  <span className="font-semibold text-navy-900">{r.manuscriptCount}</span>
                  <span className="block text-[10px] text-ink-muted">{r.publishedArticleCount} pub.</span>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex flex-wrap justify-end gap-1.5">
                    {r.activeChiefEditors.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReplaceTarget(r);
                          setReplaceEmail('');
                          setReplaceName('');
                          setReplaceReason('');
                        }}
                        className="inline-flex items-center gap-1 rounded border border-border-hairline bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:bg-slate-50"
                      >
                        <ArrowLeftRight className="h-3 w-3" /> Replace
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openAppoint(r.journal.id)}
                        className="inline-flex items-center gap-1 rounded bg-navy-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-navy-800"
                      >
                        <UserCheck className="h-3 w-3" /> Assign
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void openHistory(r.journal.id)}
                      className="inline-flex items-center gap-1 rounded border border-border-hairline bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      title="View appointment history"
                    >
                      <History className="h-3 w-3" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-xs text-ink-muted">
                  No journals match the current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Appoint / Invite Multi-Journal Chief Editor Modal */}
      {showAppoint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-border-hairline pb-3">
              <div>
                <h2 className="text-base font-bold text-navy-900">
                  {appointStep === 'form' ? 'Appoint or Invite Chief Editor' : 'Confirm Appointment Summary'}
                </h2>
                <p className="text-xs text-ink-muted">Assign one or more journals to a single Chief Editor account.</p>
              </div>
              <button type="button" onClick={() => setShowAppoint(false)} className="text-slate-400 hover:text-navy-900">
                <X className="h-5 w-5" />
              </button>
            </div>

            {appointStep === 'form' ? (
              <div className="space-y-4">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAppointMode('new')}
                    className={`flex-1 rounded-md border px-3 py-2 text-xs font-semibold ${appointMode === 'new' ? 'border-navy-900 bg-navy-900 text-white' : 'border-border-hairline text-slate-700'}`}
                  >
                    <Mail className="mr-1 inline h-3.5 w-3.5" /> Invite by Email (New User)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAppointMode('existing')}
                    className={`flex-1 rounded-md border px-3 py-2 text-xs font-semibold ${appointMode === 'existing' ? 'border-navy-900 bg-navy-900 text-white' : 'border-border-hairline text-slate-700'}`}
                  >
                    <UserCheck className="mr-1 inline h-3.5 w-3.5" /> Assign Existing Account
                  </button>
                </div>

                {appointMode === 'existing' && (
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                    <label className="block text-[11px] font-semibold text-navy-900">Search existing users</label>
                    <input
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Type name or email…"
                      className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                    <div className="mt-2 max-h-36 divide-y divide-slate-200 overflow-y-auto rounded border border-slate-200 bg-white">
                      {userMatches.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setAppointName(u.fullName);
                            setAppointEmail(u.email);
                          }}
                          className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50 ${appointEmail === u.email ? 'bg-sky-50' : ''}`}
                        >
                          <div>
                            <div className="font-semibold text-navy-900">{u.fullName}</div>
                            <div className="text-[11px] text-ink-muted">{u.email}</div>
                          </div>
                          <span className="text-[10px] font-semibold text-slate-500">
                            {u.roles.join(', ')}
                          </span>
                        </button>
                      ))}
                      {userMatches.length === 0 && (
                        <p className="px-3 py-3 text-center text-[11px] text-ink-muted">No matching users.</p>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-navy-900">Full Name *</label>
                    <input required value={appointName} onChange={(e) => setAppointName(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-navy-900">Email Address *</label>
                    <input required type="email" value={appointEmail} onChange={(e) => setAppointEmail(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-navy-900">
                    Assign Journal(s) * ({selectedJournalIds.length} selected)
                  </label>
                  <div className="mt-1.5 grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto rounded border border-slate-200 p-2.5 sm:grid-cols-2">
                    {rows.map((r) => {
                      const checked = selectedJournalIds.includes(r.journal.id);
                      return (
                        <label
                          key={r.journal.id}
                          className={`flex cursor-pointer items-start gap-2 rounded border p-2 text-xs ${checked ? 'border-navy-900 bg-sky-50/70' : 'border-slate-200 hover:bg-slate-50'}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleJournal(r.journal.id)}
                            className="mt-0.5"
                          />
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-navy-900">{r.journal.acronym}</span>
                            <span className="block truncate text-[11px] text-ink-muted">{r.journal.name}</span>
                            {r.activeChiefEditors.length > 0 && (
                              <span className="text-[10px] text-amber-700">Has active Chief Editor</span>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-navy-900">Appointment Start</label>
                    <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-navy-900">Appointment End (optional)</label>
                    <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-sm" />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={allowCoChief} onChange={(e) => setAllowCoChief(e.target.checked)} />
                  Allow Co-Chief Editor if selected journal(s) already have an active Chief Editor
                </label>

                <div>
                  <label className="block text-xs font-semibold text-navy-900">Personal Message (included in email)</label>
                  <textarea rows={2} value={message} onChange={(e) => setMessage(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-navy-900">Internal Governance Notes (admin-only)</label>
                  <input value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-1.5 text-xs" />
                </div>

                <div className="flex justify-end gap-2 border-t border-border-hairline pt-4">
                  <button type="button" onClick={() => setShowAppoint(false)} className="rounded border border-border-hairline px-4 py-2 text-xs font-semibold text-slate-700">
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!appointName.trim() || !appointEmail.trim() || selectedJournalIds.length === 0}
                    onClick={() => setAppointStep('confirm')}
                    className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                  >
                    Review Summary →
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                  <p><strong>Mode:</strong> {appointMode === 'existing' ? 'Direct Assignment (Existing Account)' : 'Invitation Email (Single-Use Link)'}</p>
                  <p><strong>Chief Editor:</strong> {appointName} ({appointEmail})</p>
                  <p><strong>Selected Journals ({selectedJournalIds.length}):</strong></p>
                  <ul className="list-disc pl-5 text-slate-700">
                    {rows
                      .filter((r) => selectedJournalIds.includes(r.journal.id))
                      .map((r) => (
                        <li key={r.journal.id}>
                          <strong>{r.journal.acronym}</strong> — {r.journal.name}
                        </li>
                      ))}
                  </ul>
                  <p><strong>Co-Chief Allowed:</strong> {allowCoChief ? 'Yes' : 'No (enforces conflict check)'}</p>
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setAppointStep('form')} className="rounded border border-border-hairline px-4 py-2 text-xs font-semibold text-slate-700">
                    ← Back
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void submitAppoint()}
                    className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
                  >
                    {submitting ? 'Processing…' : 'Confirm & Execute'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Controlled Handover / Replace Chief Editor Modal */}
      {replaceTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form onSubmit={submitReplace} className="w-full max-w-lg rounded-lg bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border-hairline pb-3">
              <div>
                <h2 className="text-base font-bold text-navy-900">Replace Chief Editor — {replaceTarget.journal.acronym}</h2>
                <p className="text-xs text-ink-muted">Old appointment history is preserved; old journal access is revoked immediately.</p>
              </div>
              <button type="button" onClick={() => setReplaceTarget(null)} className="text-slate-400 hover:text-navy-900">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <strong>Current Chief Editor(s):</strong>{' '}
              {replaceTarget.activeChiefEditors.map((c) => `${c.fullName} (${c.email})`).join(', ')}
            </div>
            <div>
              <label className="block text-xs font-semibold">Incoming Chief Editor Name *</label>
              <input required value={replaceName} onChange={(e) => setReplaceName(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Incoming Chief Editor Email *</label>
              <input required type="email" value={replaceEmail} onChange={(e) => setReplaceEmail(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Handover Reason *</label>
              <input required value={replaceReason} onChange={(e) => setReplaceReason(e.target.value)} placeholder="e.g., End of editorial term" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={reassignMs} onChange={(e) => setReassignMs(e.target.checked)} />
              Reassign open manuscripts from outgoing Chief Editor (when incoming user exists)
            </label>
            <div className="flex justify-end gap-2 border-t border-border-hairline pt-3">
              <button type="button" onClick={() => setReplaceTarget(null)} className="rounded border border-border-hairline px-4 py-2 text-xs font-semibold text-slate-700">
                Cancel
              </button>
              <button disabled={replaceSubmitting} type="submit" className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50">
                {replaceSubmitting ? 'Transferring…' : 'Execute Handover'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Appointment History Modal */}
      {historyData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-border-hairline pb-3">
              <h2 className="text-base font-bold text-navy-900">
                History — {historyData.journal.acronym}
              </h2>
              <button type="button" onClick={() => setHistoryData(null)} className="text-slate-400 hover:text-navy-900">
                <X className="h-5 w-5" />
              </button>
            </div>
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-muted">Appointments</h3>
            <div className="mb-5 divide-y divide-border-hairline rounded border border-border-hairline">
              {historyData.assignments.map((a) => (
                <div key={a.id} className="p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-navy-900">{a.fullName} ({a.email})</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold">{a.status}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-ink-muted">
                    {a.designation || a.roleName} · Start: {formatDateOnly(a.appointmentStart)}
                    {a.appointmentEnd ? ` · End: ${formatDateOnly(a.appointmentEnd)}` : ''}
                  </div>
                  {a.revokedReason && <div className="mt-1 text-[11px] text-amber-800">Reason: {a.revokedReason}</div>}
                </div>
              ))}
              {historyData.assignments.length === 0 && <p className="p-4 text-xs text-ink-muted">No appointment records yet.</p>}
            </div>

            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-ink-muted">Invitations</h3>
            <div className="divide-y divide-border-hairline rounded border border-border-hairline">
              {historyData.invitations.map((i) => (
                <div key={i.id} className="p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-navy-900">{i.fullName} ({i.email})</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold">{i.status}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-ink-muted">
                    {i.roleName} · Resent: {i.resentCount}× · Expires: {formatDateOnly(i.expiresAt)}
                  </div>
                  {i.revokedReason && <div className="mt-1 text-[11px] text-red-700">Revoked: {i.revokedReason}</div>}
                </div>
              ))}
              {historyData.invitations.length === 0 && <p className="p-4 text-xs text-ink-muted">No invitations recorded.</p>}
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}

export default function PlatformAssignmentsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-ink-muted">Loading assignments…</div>}>
      <AssignmentsInner />
    </Suspense>
  );
}
