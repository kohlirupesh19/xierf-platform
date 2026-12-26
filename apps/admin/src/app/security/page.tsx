'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Mail, Shield, ShieldCheck, Users } from 'lucide-react';
import {
  type AuthSecuritySettingsDTO,
  type MfaPolicyMode,
} from '@ijfma/shared-types';
import { DashboardShell } from '@/components/DashboardShell';
import { apiRequest, ApiError, formatDateTime } from '@/lib/api';

interface SecurityUserRow {
  id: string;
  email: string;
  username: string | null;
  fullName: string;
  emailVerified: boolean;
  accountStatus: string;
  twoFactorEnabled: boolean;
  mfaMethods: string[];
  activeSessionCount: number;
  assignedJournalCount: number;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  roles: string[];
  lastLoginAt: string | null;
}

interface SecurityAuditRow {
  id: string;
  actorEmail: string | null;
  action: string;
  outcome: string;
  ipAddress: string | null;
  createdAt: string;
}

type TabKey = 'policy' | 'users' | 'audit';

export default function SecurityConsolePage() {
  const [tab, setTab] = useState<TabKey>('policy');
  const [settings, setSettings] = useState<AuthSecuritySettingsDTO | null>(null);
  const [users, setUsers] = useState<SecurityUserRow[]>([]);
  const [logs, setLogs] = useState<SecurityAuditRow[]>([]);
  const [smtpResult, setSmtpResult] = useState<{ ok: boolean; error?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [sRes, uRes, lRes] = await Promise.all([
        apiRequest<AuthSecuritySettingsDTO>('/admin/security/settings'),
        apiRequest<{ data: SecurityUserRow[] }>('/admin/security/users'),
        apiRequest<{ data: SecurityAuditRow[] }>('/admin/security/audit-logs?limit=50'),
      ]);
      setSettings(sRes);
      setUsers(uRes.data);
      setLogs(lRes.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load security settings');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function savePolicy(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await apiRequest<AuthSecuritySettingsDTO>('/admin/security/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          mfaPolicyMode: settings.mfaPolicyMode,
          mfaRequiredRoles: settings.mfaRequiredRoles,
          allowEmailOtp: settings.allowEmailOtp,
          allowTotp: settings.allowTotp,
          otpExpirySeconds: settings.otpExpirySeconds,
          otpResendCooldownSeconds: settings.otpResendCooldownSeconds,
          otpMaxAttempts: settings.otpMaxAttempts,
          maxFailedLogins: settings.maxFailedLogins,
          lockoutMinutes: settings.lockoutMinutes,
          sessionIdleMinutes: settings.sessionIdleMinutes,
          sessionAbsoluteHours: settings.sessionAbsoluteHours,
          rememberMeDays: settings.rememberMeDays,
          requireEmailVerification: settings.requireEmailVerification,
          passwordHistoryCount: settings.passwordHistoryCount,
        }),
      });
      setSettings(updated);
      setSuccess('Authentication & security policies saved.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save policies');
    } finally {
      setSaving(false);
    }
  }

  async function testSmtp() {
    setError(null);
    setSmtpResult(null);
    try {
      const res = await apiRequest<{ ok: boolean; error?: string }>('/admin/security/smtp/verify', {
        method: 'POST',
      });
      setSmtpResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'SMTP check failed');
    }
  }

  async function updateUserAction(id: string, payload: Record<string, unknown>, msg: string) {
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/admin/security/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setSuccess(msg);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action failed');
    }
  }

  function toggleRole(role: string) {
    if (!settings) return;
    const exists = settings.mfaRequiredRoles.includes(role);
    setSettings({
      ...settings,
      mfaRequiredRoles: exists
        ? settings.mfaRequiredRoles.filter((r) => r !== role)
        : [...settings.mfaRequiredRoles, role],
    });
  }

  return (
    <DashboardShell title="Security & Authentication" breadcrumb="Administration">
      {error && (
        <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {success && (
        <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {success}
        </div>
      )}

      <div className="mb-6 flex flex-wrap gap-2 border-b border-border-hairline pb-3">
        {(
          [
            { key: 'policy', label: 'Authentication Policies', icon: ShieldCheck },
            { key: 'users', label: `User Security (${users.length})`, icon: Users },
            { key: 'audit', label: 'Security Audit Events', icon: Shield },
          ] as Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-1.5 rounded px-3.5 py-2 text-xs font-semibold ${
                tab === item.key
                  ? 'bg-navy-900 text-white'
                  : 'border border-border-hairline bg-white text-navy-900 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'policy' && settings && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-border-hairline bg-white p-5">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-navy-900">
                <Mail className="h-4 w-4 text-gold-600" /> SMTP Delivery Health
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                Status:{' '}
                <strong className={settings.smtpConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                  {settings.smtpConfigured
                    ? 'Configured on server (credentials stored in server env)'
                    : 'Not configured yet (set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS in apps/api/.env)'}
                </strong>
              </p>
              {smtpResult && (
                <p className={`mt-1 text-xs font-semibold ${smtpResult.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                  {smtpResult.ok ? 'SMTP handshake succeeded.' : `SMTP error: ${smtpResult.error}`}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void testSmtp()}
              className="rounded border border-navy-900 px-3.5 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
            >
              Verify SMTP Connection
            </button>
          </div>

          <form onSubmit={savePolicy} className="space-y-6 rounded border border-border-hairline bg-white p-6">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-navy-900">MFA Enforcement Mode</label>
                <select
                  value={settings.mfaPolicyMode}
                  onChange={(e) => setSettings({ ...settings, mfaPolicyMode: e.target.value as MfaPolicyMode })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="ALL_USERS">Mandatory for All Users</option>
                  <option value="ADMINS_ONLY">Mandatory for Administrators</option>
                  <option value="SUPER_ADMINS_ONLY">Mandatory for Super Admins Only</option>
                  <option value="SELECTED_ROLES">Mandatory for Selected Roles</option>
                  <option value="OPTIONAL">Optional (User Choice)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-900">OTP Expiry (seconds)</label>
                <input
                  type="number"
                  min={120}
                  max={900}
                  value={settings.otpExpirySeconds}
                  onChange={(e) => setSettings({ ...settings, otpExpirySeconds: Number(e.target.value) })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-900">Resend Cooldown (seconds)</label>
                <input
                  type="number"
                  min={30}
                  max={300}
                  value={settings.otpResendCooldownSeconds}
                  onChange={(e) => setSettings({ ...settings, otpResendCooldownSeconds: Number(e.target.value) })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-900">Max OTP Attempts / Challenge</label>
                <input
                  type="number"
                  min={3}
                  max={10}
                  value={settings.otpMaxAttempts}
                  onChange={(e) => setSettings({ ...settings, otpMaxAttempts: Number(e.target.value) })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-900">Max Failed Logins Before Lockout</label>
                <input
                  type="number"
                  min={3}
                  max={15}
                  value={settings.maxFailedLogins}
                  onChange={(e) => setSettings({ ...settings, maxFailedLogins: Number(e.target.value) })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-900">Lockout Duration (minutes)</label>
                <input
                  type="number"
                  min={5}
                  max={1440}
                  value={settings.lockoutMinutes}
                  onChange={(e) => setSettings({ ...settings, lockoutMinutes: Number(e.target.value) })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-900">Session Idle Timeout (minutes)</label>
                <input
                  type="number"
                  min={5}
                  max={480}
                  value={settings.sessionIdleMinutes}
                  onChange={(e) => setSettings({ ...settings, sessionIdleMinutes: Number(e.target.value) })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-900">Session Absolute Max (hours)</label>
                <input
                  type="number"
                  min={1}
                  max={72}
                  value={settings.sessionAbsoluteHours}
                  onChange={(e) => setSettings({ ...settings, sessionAbsoluteHours: Number(e.target.value) })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-navy-900">Password History Count</label>
                <input
                  type="number"
                  min={0}
                  max={12}
                  value={settings.passwordHistoryCount}
                  onChange={(e) => setSettings({ ...settings, passwordHistoryCount: Number(e.target.value) })}
                  className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-6 border-t border-border-hairline pt-4 text-xs font-medium text-navy-900">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.allowEmailOtp}
                  onChange={(e) => setSettings({ ...settings, allowEmailOtp: e.target.checked })}
                />
                Allow Email OTP
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.allowTotp}
                  onChange={(e) => setSettings({ ...settings, allowTotp: e.target.checked })}
                />
                Allow Authenticator App (TOTP)
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={settings.requireEmailVerification}
                  onChange={(e) => setSettings({ ...settings, requireEmailVerification: e.target.checked })}
                />
                Require Email Verification Before Login
              </label>
            </div>

            {settings.mfaPolicyMode === 'SELECTED_ROLES' && (
              <div className="border-t border-border-hairline pt-4">
                <p className="mb-2 text-xs font-semibold text-navy-900">Roles Requiring MFA:</p>
                <div className="flex flex-wrap gap-3 text-xs">
                  {Array.from(
                    new Set([
                      'SUPER_ADMIN',
                      'CHIEF_EDITOR',
                      'EDITORIAL_BOARD',
                      'REVIEWER',
                      ...settings.mfaRequiredRoles,
                    ]),
                  ).map((r) => (
                    <label key={r} className="inline-flex items-center gap-1.5 rounded border border-border-hairline px-2.5 py-1.5">
                      <input
                        type="checkbox"
                        checked={settings.mfaRequiredRoles.includes(r)}
                        onChange={() => toggleRole(r)}
                      />
                      {r.replace(/_/g, ' ')}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-border-hairline pt-4">
              <p className="text-[11px] text-ink-muted">
                Last updated: {formatDateTime(settings.updatedAt)}
              </p>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {saving ? 'Saving…' : 'Save Security Policies'}
              </button>
            </div>
          </form>
        </div>
      )}

      {tab === 'users' && (
        <div className="table-wrapper rounded border border-border-hairline bg-white">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border-hairline bg-surface uppercase text-ink-muted">
                <th className="px-4 py-3 font-semibold">User</th>
                <th className="px-4 py-3 font-semibold">Email Status</th>
                <th className="px-4 py-3 font-semibold">Account</th>
                <th className="px-4 py-3 font-semibold">MFA</th>
                <th className="px-4 py-3 font-semibold">Sessions</th>
                <th className="px-4 py-3 text-right font-semibold">Security Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-navy-900">{u.fullName}</div>
                    <div className="text-ink-muted">{u.email}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-ink-muted">
                      {u.roles.join(', ')} · {u.assignedJournalCount} journal(s)
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${u.emailVerified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>
                      {u.emailVerified ? 'VERIFIED' : 'UNVERIFIED'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      u.accountStatus === 'ACTIVE'
                        ? 'bg-emerald-100 text-emerald-800'
                        : u.accountStatus === 'SUSPENDED'
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-900'
                    }`}>
                      {u.accountStatus}
                    </span>
                    {u.lockedUntil && <div className="mt-0.5 text-[10px] text-red-700">Locked</div>}
                  </td>
                  <td className="px-4 py-3">
                    {u.twoFactorEnabled ? 'TOTP + Email OTP' : 'Email OTP'}
                  </td>
                  <td className="px-4 py-3 font-mono">{u.activeSessionCount}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      {!u.emailVerified && (
                        <button
                          type="button"
                          onClick={() => void updateUserAction(u.id, { emailVerified: true, accountStatus: 'ACTIVE' }, `Marked ${u.email} verified.`)}
                          className="rounded border border-emerald-300 px-2 py-1 text-[11px] font-semibold text-emerald-800"
                        >
                          Verify
                        </button>
                      )}
                      {u.accountStatus === 'LOCKED' && (
                        <button
                          type="button"
                          onClick={() => void updateUserAction(u.id, { unlockAccount: true }, `Unlocked ${u.email}.`)}
                          className="rounded border border-blue-300 px-2 py-1 text-[11px] font-semibold text-blue-800"
                        >
                          Unlock
                        </button>
                      )}
                      {u.activeSessionCount > 0 && (
                        <button
                          type="button"
                          onClick={() => void updateUserAction(u.id, { revokeSessions: true }, `Revoked sessions for ${u.email}.`)}
                          className="rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-navy-900"
                        >
                          Revoke Sessions
                        </button>
                      )}
                      {u.twoFactorEnabled && (
                        <button
                          type="button"
                          onClick={() => void updateUserAction(u.id, { resetMfa: true }, `Reset TOTP for ${u.email}.`)}
                          className="rounded border border-amber-300 px-2 py-1 text-[11px] font-semibold text-amber-900"
                        >
                          Reset TOTP
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void updateUserAction(
                            u.id,
                            { accountStatus: u.accountStatus === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED' },
                            `${u.accountStatus === 'SUSPENDED' ? 'Reactivated' : 'Suspended'} ${u.email}.`,
                          )
                        }
                        className="rounded border border-red-300 px-2 py-1 text-[11px] font-semibold text-red-700"
                      >
                        {u.accountStatus === 'SUSPENDED' ? 'Activate' : 'Suspend'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'audit' && (
        <div className="table-wrapper rounded border border-border-hairline bg-white">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border-hairline bg-surface uppercase text-ink-muted">
                <th className="px-4 py-3 font-semibold">Timestamp</th>
                <th className="px-4 py-3 font-semibold">Actor</th>
                <th className="px-4 py-3 font-semibold">Action</th>
                <th className="px-4 py-3 font-semibold">Outcome</th>
                <th className="px-4 py-3 font-semibold">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 text-ink-muted">{formatDateTime(l.createdAt)}</td>
                  <td className="px-4 py-3">{l.actorEmail || '—'}</td>
                  <td className="px-4 py-3 font-mono font-semibold text-navy-900">{l.action}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                      l.outcome === 'SUCCESS'
                        ? 'bg-emerald-100 text-emerald-800'
                        : l.outcome === 'DENIED'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-red-100 text-red-800'
                    }`}>
                      {l.outcome}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono">{l.ipAddress || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DashboardShell>
  );
}
