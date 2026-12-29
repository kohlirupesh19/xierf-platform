'use client';

import { apiRequest, formatDateOnly } from '@/lib/api';
import type { TeamMember } from '../types';
import type { TabMessages } from '../useTabMessages';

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

export interface BoardInviteDraft {
  fullName: string;
  email: string;
  designation: string;
  start: string;
  end: string;
  permissions: Record<string, boolean>;
}

export const EMPTY_BOARD_INVITE: BoardInviteDraft = {
  fullName: '',
  email: '',
  designation: 'Associate Editor',
  start: '',
  end: '',
  permissions: {
    canViewAllManuscripts: false,
    canScreenManuscripts: true,
    canInviteReviewers: true,
    canViewReviewReports: true,
    canSubmitRecommendations: true,
    canIssueFinalDecisions: false,
  },
};

interface TeamTabProps {
  journalId: string;
  /** Everybody on the journal except reviewers. */
  members: TeamMember[];
  workload: Record<string, { open: number; done: number }>;
  draft: BoardInviteDraft;
  onDraftChange: (draft: BoardInviteDraft) => void;
  onAssignTask: (userId: string) => void;
  messages: TabMessages;
  onChanged: () => Promise<void>;
}

/** Appoints board members and decides what each of them may do. */
export function TeamTab(props: TeamTabProps) {
  const { journalId, members, workload, draft, onDraftChange, onAssignTask, messages, onChanged } = props;

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    const sent = await messages.run(async () => {
      const res = await apiRequest<{ emailSent: boolean }>('/editorial/invitations', {
        method: 'POST',
        body: JSON.stringify({
          email: draft.email.trim().toLowerCase(),
          fullName: draft.fullName.trim(),
          roleName: 'EDITORIAL_BOARD',
          designation: draft.designation,
          journalId,
          appointmentStart: draft.start || undefined,
          appointmentEnd: draft.end || undefined,
          permissionsOverride: draft.permissions,
        }),
      });
      return res.emailSent
        ? `Invited ${draft.fullName} as ${draft.designation}.`
        : `Appointment created for ${draft.fullName} (check SMTP delivery logs).`;
    }, 'Invitation failed.');
    if (!sent) return;
    // The next invitation is often for the same position, so designation and permissions stay.
    onDraftChange({ ...draft, fullName: '', email: '', start: '', end: '' });
    await onChanged();
  }

  async function toggleMemberPermission(m: TeamMember, key: string) {
    const current = m.permissionsOverride ?? {};
    await messages.run(async () => {
      await apiRequest(`/editorial/journals/${journalId}/members/${m.userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ permissionsOverride: { ...current, [key]: !current[key] } }),
      });
      await onChanged();
      return `Updated permissions for ${m.user.fullName}.`;
    }, 'Permission update failed.');
  }

  return (
    <div className="space-y-6">
      <form onSubmit={invite} className="space-y-4 rounded border border-border-hairline bg-white p-5">
        <h2 className="text-sm font-bold text-navy-900">Appoint / Invite Editorial Board Member</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input required placeholder="Full Name *" value={draft.fullName} onChange={(e) => onDraftChange({ ...draft, fullName: e.target.value })} className="rounded border border-slate-300 px-3 py-2 text-xs" />
          <input required type="email" placeholder="Professional Email *" value={draft.email} onChange={(e) => onDraftChange({ ...draft, email: e.target.value })} className="rounded border border-slate-300 px-3 py-2 text-xs" />
          <select value={draft.designation} onChange={(e) => onDraftChange({ ...draft, designation: e.target.value })} className="rounded border border-slate-300 px-3 py-2 text-xs">
            {DESIGNATIONS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <input type="date" value={draft.start} onChange={(e) => onDraftChange({ ...draft, start: e.target.value })} title="Appointment start" className="rounded border border-slate-300 px-3 py-2 text-xs" />
          <input type="date" value={draft.end} onChange={(e) => onDraftChange({ ...draft, end: e.target.value })} title="Appointment end" className="rounded border border-slate-300 px-3 py-2 text-xs" />
        </div>
        <div className="flex flex-wrap gap-3 text-xs">
          {DELEGATION_FLAGS.map((f) => (
            <label key={f.key} className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5">
              <input
                type="checkbox"
                checked={Boolean(draft.permissions[f.key])}
                onChange={(e) => onDraftChange({ ...draft, permissions: { ...draft.permissions, [f.key]: e.target.checked } })}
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
        {members.map((m) => {
          const wl = workload[m.userId];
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
                    onClick={() => onAssignTask(m.userId)}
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
        {members.length === 0 && (
          <div className="rounded border border-border-hairline bg-white p-6 text-center text-xs text-ink-muted">
            No editorial board members appointed yet.
          </div>
        )}
      </div>
    </div>
  );
}
