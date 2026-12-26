'use client';

import { useCallback, useEffect, useState } from 'react';
import { Library, Mail, Plus, X } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { StatusBadge } from '@/components/StatusBadge';
import { apiRequest, ApiError, formatDateTime } from '@/lib/api';

type SimplifiedRole = 'SUPER_ADMIN' | 'CHIEF_EDITOR' | 'EDITORIAL_BOARD' | 'REVIEWER';

const ROLE_OPTIONS: Array<{
  value: SimplifiedRole;
  label: string;
  journalSpecific: boolean;
}> = [
  { value: 'SUPER_ADMIN', label: 'Super Admin', journalSpecific: false },
  { value: 'CHIEF_EDITOR', label: 'Editor in Chief (Journal-Specific)', journalSpecific: true },
  { value: 'EDITORIAL_BOARD', label: 'Editorial Board Member (Journal-Specific)', journalSpecific: true },
  { value: 'REVIEWER', label: 'Reviewer (Journal-Specific)', journalSpecific: true },
];

const ROLE_DISPLAY_LABEL: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  CHIEF_EDITOR: 'Editor in Chief',
  EDITORIAL_BOARD: 'Editorial Board Member',
  REVIEWER: 'Reviewer',
};

interface JournalOpt {
  id: string;
  name: string;
  acronym: string;
  status: string;
}

interface AdminUserItem {
  id: string;
  email: string;
  username?: string | null;
  fullName: string;
  authenticationPolicy?: 'EMAIL_OTP_ONLY' | 'PASSWORD_REQUIRED';
  isProtectedAccount?: boolean;
  isActive: boolean;
  emailVerified?: boolean;
  accountStatus?: string;
  twoFactorEnabled: boolean;
  lastLoginAt: string | null;
  roles: string[];
  assignedJournalCount?: number;
  assignedJournals?: Array<{ id: string; acronym: string; name: string }>;
}

export default function AdministratorsPage() {
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [journals, setJournals] = useState<JournalOpt[]>([]);
  const [formOpen, setFormOpen] = useState(false);

  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [selectedRole, setSelectedRole] = useState<SimplifiedRole>('CHIEF_EDITOR');
  const [onboardingMode, setOnboardingMode] = useState<'invite' | 'password'>('invite');
  const [password, setPassword] = useState('');
  const [selectedJournalIds, setSelectedJournalIds] = useState<string[]>([]);
  const [markVerified, setMarkVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Manage Journals modal for existing users
  const [editUser, setEditUser] = useState<AdminUserItem | null>(null);
  const [editJournalIds, setEditJournalIds] = useState<string[]>([]);
  const [savingJournals, setSavingJournals] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [uRes, jRes] = await Promise.all([
        apiRequest<{ data: AdminUserItem[] }>('/admin/users'),
        apiRequest<{ data: JournalOpt[] }>('/admin/journals'),
      ]);
      setUsers(uRes.data);
      setJournals(jRes.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load accounts');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const isSuperAdminRole = selectedRole === 'SUPER_ADMIN';

  const toggleCreateJournal = (id: string) => {
    setSelectedJournalIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleEditJournal = (id: string) => {
    setEditJournalIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (isSuperAdminRole) {
      setError(
        'Super Administrator accounts use Email OTP only and cannot be created through this form. Only the pre-authorized protected Super Administrators are allowed.',
      );
      return;
    }

    if (selectedJournalIds.length === 0) {
      setError('Select at least one journal to grant access for this journal-specific role.');
      return;
    }

    setSubmitting(true);
    try {
      if (onboardingMode === 'invite') {
        // Reuse existing email invitation flows
        if (selectedRole === 'CHIEF_EDITOR') {
          const res = await apiRequest<{ emailSent: boolean; emailError?: string; mode: string }>(
            '/platform/chief-editor-invitations',
            {
              method: 'POST',
              body: JSON.stringify({
                email: email.trim().toLowerCase(),
                fullName: fullName.trim(),
                journalIds: selectedJournalIds,
                allowCoChief: false,
                assignExistingImmediately: true,
              }),
            },
          );
          setSuccess(
            res.mode === 'DIRECT_ASSIGNMENT'
              ? `Assigned existing account ${email} as Editor in Chief for the selected journal(s).`
              : res.emailSent
                ? `Email invitation sent to ${email} as Editor in Chief.`
                : `Invitation created for ${email}, but email failed: ${res.emailError || 'SMTP error'}.`,
          );
        } else {
          let sentCount = 0;
          for (const jId of selectedJournalIds) {
            const res = await apiRequest<{ emailSent: boolean }>('/editorial/invitations', {
              method: 'POST',
              body: JSON.stringify({
                email: email.trim().toLowerCase(),
                fullName: fullName.trim(),
                roleName: selectedRole,
                designation: ROLE_DISPLAY_LABEL[selectedRole],
                journalId: jId,
              }),
            });
            if (res.emailSent) sentCount += 1;
          }
          setSuccess(
            `Sent ${selectedJournalIds.length} journal-specific invitation(s) to ${email} (${sentCount} email(s) delivered).`,
          );
        }
      } else {
        await apiRequest('/admin/users', {
          method: 'POST',
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            username: username.trim() || undefined,
            fullName: fullName.trim(),
            password,
            roles: [selectedRole],
            journalIds: selectedJournalIds,
            emailVerified: markVerified,
            sendVerificationEmail: !markVerified,
          }),
        });
        setSuccess(
          markVerified
            ? `Account created and granted access to ${selectedJournalIds.length} journal(s) for ${email}.`
            : `Account created for ${email} with ${selectedJournalIds.length} journal(s). Email verification OTP sent if SMTP is configured.`,
        );
      }

      setEmail('');
      setUsername('');
      setFullName('');
      setPassword('');
      setSelectedJournalIds([]);
      setMarkVerified(false);
      setFormOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add user');
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(u: AdminUserItem) {
    setError(null);
    try {
      await apiRequest(`/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      setSuccess(`Updated account status for ${u.email}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Update failed');
    }
  }

  function openManageJournals(u: AdminUserItem) {
    setEditUser(u);
    setEditJournalIds((u.assignedJournals ?? []).map((j) => j.id));
    setError(null);
  }

  async function saveManagedJournals() {
    if (!editUser) return;
    setSavingJournals(true);
    setError(null);
    try {
      await apiRequest(`/admin/users/${editUser.id}/journals`, {
        method: 'PUT',
        body: JSON.stringify({ journalIds: editJournalIds }),
      });
      setSuccess(`Updated journal access for ${editUser.fullName}.`);
      setEditUser(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update journal access');
    } finally {
      setSavingJournals(false);
    }
  }

  return (
    <DashboardShell
      title="User & Accounts"
      breadcrumb="Publisher Governance · Roles & Journal Access"
      actions={
        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
        >
          <Plus className="h-4 w-4" /> Add / Invite User
        </button>
      }
    >
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {success && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{success}</div>}

      {formOpen && (
        <form onSubmit={handleCreate} className="mb-6 space-y-4 rounded-lg border border-border-hairline bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-navy-900">Add or Invite User</h2>
              <p className="text-xs text-ink-muted">
                Journal-specific roles only get access to the specific journal(s) selected below.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold">Full Name *</label>
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Email *</label>
              <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold">Role *</label>
              <select
                value={selectedRole}
                onChange={(e) => {
                  const nextRole = e.target.value as SimplifiedRole;
                  setSelectedRole(nextRole);
                  if (nextRole === 'SUPER_ADMIN') {
                    setPassword('');
                    setSelectedJournalIds([]);
                  }
                }}
                className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {ROLE_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>

            {!isSuperAdminRole ? (
              <div>
                <label className="block text-xs font-semibold">Onboarding Method</label>
                <div className="mt-1 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setOnboardingMode('invite')}
                    className={`flex-1 inline-flex items-center justify-center gap-1 rounded border px-3 py-2 text-xs font-semibold ${onboardingMode === 'invite' ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
                  >
                    <Mail className="h-3.5 w-3.5" /> Email Invitation
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnboardingMode('password')}
                    className={`flex-1 rounded border px-3 py-2 text-xs font-semibold ${onboardingMode === 'password' ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
                  >
                    Set Password
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">Passwordless Email OTP Verification</p>
                <p className="mt-0.5">
                  Super Admins do not require a password — login uses Email OTP verification only. Creating extra Super Admins here is disabled.
                </p>
              </div>
            )}

            {!isSuperAdminRole && onboardingMode === 'password' && (
              <>
                <div>
                  <label className="block text-xs font-semibold">Username (optional)</label>
                  <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="j.smith" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold">Initial Password (min 12 chars, mixed + symbol) *</label>
                  <input required type="password" minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-navy-900 sm:col-span-2">
                  <input type="checkbox" checked={markVerified} onChange={(e) => setMarkVerified(e.target.checked)} />
                  Mark email pre-verified (skip email verification step)
                </label>
              </>
            )}

            {!isSuperAdminRole && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-navy-900">
                  Grant Access to Specific Journal(s) * ({selectedJournalIds.length} selected)
                </label>
                <div className="mt-1.5 grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto rounded border border-slate-200 p-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {journals.map((j) => {
                    const checked = selectedJournalIds.includes(j.id);
                    return (
                      <label
                        key={j.id}
                        className={`flex cursor-pointer items-start gap-2 rounded border p-2 text-xs ${checked ? 'border-navy-900 bg-sky-50' : 'border-slate-200 hover:bg-slate-50'}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCreateJournal(j.id)}
                          className="mt-0.5"
                        />
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-navy-900">{j.acronym}</span>
                          <span className="block truncate text-[11px] text-ink-muted">{j.name}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="rounded border border-border-hairline px-4 py-2 text-xs font-semibold">Cancel</button>
            <button
              type="submit"
              disabled={submitting || isSuperAdminRole}
              className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSuperAdminRole
                ? 'Email OTP Only (Restricted)'
                : submitting
                  ? 'Processing…'
                  : onboardingMode === 'invite'
                    ? 'Send Email Invitation'
                    : 'Create Account'}
            </button>
          </div>
        </form>
      )}

      <div className="table-wrapper rounded-lg border border-border-hairline bg-white overflow-x-auto">
        <table className="w-full min-w-[820px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border-hairline bg-surface text-[11px] uppercase tracking-wider text-ink-muted">
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Email</th>
              <th className="px-4 py-3 font-semibold">Role</th>
              <th className="px-4 py-3 font-semibold">Journal Access</th>
              <th className="px-4 py-3 font-semibold">Auth Method</th>
              <th className="px-4 py-3 font-semibold">Last Login</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {users.map((u) => {
              const isSa = u.roles.includes('SUPER_ADMIN');
              const assigned = u.assignedJournals ?? [];
              return (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-semibold text-navy-900">
                    {u.fullName}
                    {u.username && <div className="text-[11px] font-normal text-ink-muted">@{u.username}</div>}
                  </td>
                  <td className="px-4 py-3 text-xs">{u.email}</td>
                  <td className="px-4 py-3 text-xs font-medium text-navy-900">
                    {u.roles.map((r) => ROLE_DISPLAY_LABEL[r] ?? r.replace(/_/g, ' ')).join(', ')}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {isSa ? (
                      <span className="rounded bg-navy-900 px-2 py-0.5 text-[10px] font-bold text-gold-400">
                        All Journals (Supervisor)
                      </span>
                    ) : assigned.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {assigned.map((j) => (
                          <span key={j.id} className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-navy-900">
                            {j.acronym}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-[11px] italic text-amber-700">No journals assigned</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {u.authenticationPolicy === 'EMAIL_OTP_ONLY' || isSa ? (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                        Email OTP Only
                      </span>
                    ) : (
                      <span>{u.twoFactorEnabled ? 'Password + TOTP / Email' : 'Password + Email OTP'}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-muted">{formatDateTime(u.lastLoginAt)}</td>
                  <td className="px-4 py-3"><StatusBadge status={u.isActive ? 'ACTIVE' : 'ARCHIVED'} /></td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {!isSa && (
                        <button
                          type="button"
                          onClick={() => openManageJournals(u)}
                          className="inline-flex items-center gap-1 rounded border border-border-hairline px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-slate-100"
                        >
                          <Library className="h-3 w-3" /> Journals
                        </button>
                      )}
                      {!u.isProtectedAccount && (
                        <button
                          type="button"
                          onClick={() => void toggleActive(u)}
                          className="rounded border border-border-hairline px-2.5 py-1 text-xs font-semibold text-navy-900 hover:bg-slate-100"
                        >
                          {u.isActive ? 'Deactivate' : 'Reactivate'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Manage Specific Journal Access Modal */}
      {editUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-lg bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border-hairline pb-3">
              <div>
                <h2 className="text-base font-bold text-navy-900">Manage Journal Access</h2>
                <p className="text-xs text-ink-muted">
                  {editUser.fullName} ({editUser.email}) — {editUser.roles.map((r) => ROLE_DISPLAY_LABEL[r] ?? r).join(', ')}
                </p>
              </div>
              <button type="button" onClick={() => setEditUser(null)} className="text-slate-400 hover:text-navy-900">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid max-h-72 grid-cols-1 gap-1.5 overflow-y-auto rounded border border-slate-200 p-2.5 sm:grid-cols-2">
              {journals.map((j) => {
                const checked = editJournalIds.includes(j.id);
                return (
                  <label
                    key={j.id}
                    className={`flex cursor-pointer items-start gap-2 rounded border p-2 text-xs ${checked ? 'border-navy-900 bg-sky-50' : 'border-slate-200 hover:bg-slate-50'}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleEditJournal(j.id)}
                      className="mt-0.5"
                    />
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-navy-900">{j.acronym}</span>
                      <span className="block truncate text-[11px] text-ink-muted">{j.name}</span>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 border-t border-border-hairline pt-3">
              <button type="button" onClick={() => setEditUser(null)} className="rounded border border-border-hairline px-4 py-2 text-xs font-semibold">
                Cancel
              </button>
              <button
                type="button"
                disabled={savingJournals}
                onClick={() => void saveManagedJournals()}
                className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
              >
                {savingJournals ? 'Saving…' : `Save Access (${editJournalIds.length} journals)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
