'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import QRCode from 'qrcode';
import {
  Copy,
  History,
  KeyRound,
  Laptop,
  Lock,
  Mail,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import type { SessionSummary } from '@ijfma/shared-types';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/components/AuthContext';
import { OtpInput } from '@/components/OtpInput';
import { StepUpField, stepUpPayload, type StepUpMethod } from '@/components/StepUpField';
import { apiRequest, ApiError, formatDateTime } from '@/lib/api';

interface MfaStatus {
  mfaRequired: boolean;
  mfaPolicyMode: string;
  allowEmailOtp: boolean;
  allowTotp: boolean;
  emailOtpEnabled: boolean;
  totpEnabled: boolean;
  preferredMfaMethod: 'EMAIL_OTP' | 'TOTP';
  recoveryCodesRemaining: number;
  smtpConfigured: boolean;
}

interface SecurityEvent {
  id: string;
  action: string;
  outcome: string;
  ipAddress: string | null;
  deviceLabel: string;
  createdAt: string;
}

interface DeviceItem {
  deviceLabel: string;
  ipAddress: string | null;
  lastSeenAt: string;
  activeCount: number;
  isCurrent: boolean;
}

type TabKey = 'mfa' | 'password' | 'sessions' | 'activity';

const TAB_KEYS: readonly TabKey[] = ['mfa', 'password', 'sessions', 'activity'];

function toTabKey(value: string | null): TabKey {
  return TAB_KEYS.find((key) => key === value) ?? 'mfa';
}

export default function AccountSecurityPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-ink-muted">Loading account…</div>}>
      <AccountSecurity />
    </Suspense>
  );
}

function AccountSecurity() {
  const { user, refresh } = useAuth();
  const requestedTab = useSearchParams().get('tab');
  const [tab, setTab] = useState<TabKey>(toTabKey(requestedTab));
  useEffect(() => setTab(toTabKey(requestedTab)), [requestedTab]);

  const isPasswordless = user?.authenticationPolicy === 'EMAIL_OTP_ONLY';
  const stepUpMethod: StepUpMethod = isPasswordless ? 'totp' : 'password';
  const mustChangePassword = Boolean(user?.mustChangePassword);
  const mustEnrolMfa = Boolean(user?.requireMfaReenroll);
  const isRestricted = mustChangePassword || mustEnrolMfa;

  const [mfa, setMfa] = useState<MfaStatus | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [devices, setDevices] = useState<DeviceItem[]>([]);
  const [activity, setActivity] = useState<SecurityEvent[]>([]);

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // TOTP enrollment
  const [setupData, setSetupData] = useState<{ secret: string; otpAuthUri: string; qrDataUrl?: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [disableProof, setDisableProof] = useState('');

  // Recovery codes
  const [regenProof, setRegenProof] = useState('');
  const [newRecoveryCodes, setNewRecoveryCodes] = useState<string[] | null>(null);

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [mfaRes, sessRes, devRes, actRes] = await Promise.allSettled([
      apiRequest<MfaStatus>('/auth/mfa/status'),
      apiRequest<{ data: SessionSummary[] }>('/auth/sessions'),
      apiRequest<{ data: DeviceItem[] }>('/auth/security/devices'),
      apiRequest<{ data: SecurityEvent[] }>('/auth/security/activity'),
    ]);
    if (mfaRes.status === 'fulfilled') setMfa(mfaRes.value);
    if (sessRes.status === 'fulfilled') setSessions(sessRes.value.data);
    if (devRes.status === 'fulfilled') setDevices(devRes.value.data);
    if (actRes.status === 'fulfilled') setActivity(actRes.value.data);
    const failure = [mfaRes, sessRes, devRes, actRes].find((res) => res.status === 'rejected');
    // Until the required step is done the API refuses everything else on purpose.
    if (failure && !isRestricted) {
      setError(failure.reason instanceof ApiError ? failure.reason.message : 'Unable to load security details');
    }
  }, [isRestricted]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setMessage(null);
    setError(null);
    try {
      const res = await apiRequest<{ message: string }>('/auth/password/change', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setMessage(res.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await Promise.all([refresh(), loadAll()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Password change failed');
    }
  }

  async function startTotp() {
    setError(null);
    setMessage(null);
    try {
      const data = await apiRequest<{ secret: string; otpAuthUri: string }>('/auth/mfa/enroll', {
        method: 'POST',
      });
      const qrDataUrl = await QRCode.toDataURL(data.otpAuthUri, { width: 200, margin: 1 });
      setSetupData({ ...data, qrDataUrl });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not initiate authenticator setup');
    }
  }

  async function confirmTotp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{ enabled: boolean; recoveryCodes?: string[] }>(
        '/auth/mfa/confirm',
        { method: 'POST', body: JSON.stringify({ code: totpCode }) },
      );
      setSetupData(null);
      setTotpCode('');
      if (res.recoveryCodes) {
        setNewRecoveryCodes(res.recoveryCodes);
      }
      setMessage('Authenticator app enabled successfully.');
      await Promise.all([refresh(), loadAll()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed');
    }
  }

  async function handleDisableTotp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await apiRequest('/auth/mfa/disable', {
        method: 'POST',
        body: JSON.stringify(stepUpPayload(stepUpMethod, disableProof)),
      });
      setDisableProof('');
      setMessage('Authenticator app disabled.');
      await Promise.all([refresh(), loadAll()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to disable authenticator app');
    }
  }

  async function handlePreferred(method: 'EMAIL_OTP' | 'TOTP') {
    setError(null);
    setMessage(null);
    try {
      await apiRequest('/auth/mfa/preferred', {
        method: 'POST',
        body: JSON.stringify({ method }),
      });
      setMessage(`Preferred sign-in verification set to ${method === 'TOTP' ? 'Authenticator App' : 'Email OTP'}.`);
      await Promise.all([refresh(), loadAll()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update preference');
    }
  }

  // A passwordless account without an authenticator app has nothing further to prove beyond its email sign-in.
  const needsRegenProof = !isPasswordless || Boolean(mfa?.totpEnabled);

  async function handleRegenerateCodes(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{ recoveryCodes: string[] }>(
        '/auth/security/recovery-codes/regenerate',
        { method: 'POST', body: JSON.stringify(needsRegenProof ? stepUpPayload(stepUpMethod, regenProof) : {}) },
      );
      setNewRecoveryCodes(res.recoveryCodes);
      setRegenProof('');
      setMessage('New backup recovery codes generated. Save them securely — they are only shown once.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not regenerate recovery codes');
    }
  }

  async function handleRevokeSession(id: string) {
    setError(null);
    try {
      await apiRequest(`/auth/sessions/${id}`, { method: 'DELETE' });
      setMessage('Session revoked.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to revoke session');
    }
  }

  async function handleRevokeOthers() {
    setError(null);
    try {
      const res = await apiRequest<{ revokedCount: number }>('/auth/sessions/revoke-all', {
        method: 'POST',
        body: JSON.stringify({ includeCurrent: false }),
      });
      setMessage(`Signed out ${res.revokedCount} other session(s).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to revoke sessions');
    }
  }

  return (
    <DashboardShell title="Account & Security" breadcrumb="Profile">
      {error && (
        <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          {message}
        </div>
      )}

      {isRestricted && (
        <div role="status" className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          {mustChangePassword
            ? 'Please replace your temporary password. The rest of the dashboard opens as soon as you do.'
            : 'Please set up your authenticator app again. The rest of the dashboard opens as soon as you do.'}
        </div>
      )}

      <div className="mb-6 flex flex-wrap gap-2 border-b border-border-hairline pb-3">
        {(
          [
            { key: 'mfa', label: 'Two-Factor & Recovery', icon: ShieldCheck },
            { key: 'password', label: 'Password', icon: Lock },
            { key: 'sessions', label: `Active Sessions (${sessions.length})`, icon: Laptop },
            { key: 'activity', label: 'Login History', icon: History },
          ] as Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-1.5 rounded px-3.5 py-2 text-xs font-semibold transition ${
                active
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

      {tab === 'mfa' && (
        <div className="space-y-6">
          {newRecoveryCodes && (
            <div className="rounded border-2 border-amber-400 bg-amber-50 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-amber-950">
                  Save Your One-Time Backup Recovery Codes
                </h2>
                <button
                  type="button"
                  onClick={() => void navigator.clipboard.writeText(newRecoveryCodes.join('\n'))}
                  className="inline-flex items-center gap-1 rounded bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy All
                </button>
              </div>
              <p className="mt-1 text-xs text-amber-900">
                Store these codes in a password manager or offline safe. Each code can be used once if you lose access to Email OTP or your authenticator app. They will not be shown again.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {newRecoveryCodes.map((c) => (
                  <code key={c} className="rounded border border-amber-300 bg-white px-2.5 py-1.5 text-center font-mono text-xs font-bold text-navy-900">
                    {c}
                  </code>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Email OTP */}
            <section className="space-y-3 rounded border border-border-hairline bg-white p-6">
              <h2 className="flex items-center gap-2 border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">
                <Mail className="h-4 w-4 text-gold-600" /> Email OTP (Primary Verification)
              </h2>
              <p className="text-xs text-ink-muted">
                Registered email: <strong className="text-navy-900">{user?.email}</strong>{' '}
                {user?.emailVerified ? (
                  <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">VERIFIED</span>
                ) : (
                  <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">UNVERIFIED</span>
                )}
              </p>
              <p className="text-xs text-ink-muted">
                Policy status:{' '}
                <strong className="text-navy-900">
                  {mfa?.mfaRequired ? 'MFA Mandatory for your role' : 'MFA Optional'}
                </strong>{' '}
                ({mfa?.mfaPolicyMode})
              </p>
              <p className="text-xs text-ink-muted">
                SMTP delivery:{' '}
                <strong className={mfa?.smtpConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                  {mfa?.smtpConfigured ? 'Configured' : 'Not configured in this environment'}
                </strong>
              </p>
              {mfa?.allowEmailOtp && mfa?.totpEnabled && (
                <button
                  type="button"
                  onClick={() => void handlePreferred('EMAIL_OTP')}
                  disabled={mfa.preferredMfaMethod === 'EMAIL_OTP'}
                  className="rounded border border-border-hairline px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:bg-emerald-50 disabled:text-emerald-800"
                >
                  {mfa.preferredMfaMethod === 'EMAIL_OTP' ? 'Default Method' : 'Set as Default Method'}
                </button>
              )}
            </section>

            {/* TOTP Authenticator */}
            <section className="space-y-4 rounded border border-border-hairline bg-white p-6">
              <h2 className="flex items-center gap-2 border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">
                <Smartphone className="h-4 w-4 text-gold-600" /> Authenticator App (TOTP)
              </h2>
              <p className="text-xs text-ink-muted">
                Status:{' '}
                <strong className={mfa?.totpEnabled ? 'text-emerald-700' : 'text-navy-900'}>
                  {mfa?.totpEnabled ? 'Enabled' : 'Not enabled'}
                </strong>
              </p>

              {(!mfa?.totpEnabled || mustEnrolMfa) && !setupData && mfa?.allowTotp && (
                <button
                  type="button"
                  onClick={() => void startTotp()}
                  className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
                >
                  Set Up Authenticator App
                </button>
              )}

              {setupData && (
                <form onSubmit={confirmTotp} className="space-y-4 rounded border border-blue-200 bg-blue-50 p-4">
                  <p className="text-xs text-slate-800">
                    Scan this QR code in Google Authenticator, Microsoft Authenticator, or 1Password (generated locally in your browser):
                  </p>
                  {setupData.qrDataUrl && (
                    <img
                      src={setupData.qrDataUrl}
                      alt="TOTP Authenticator QR Code"
                      className="mx-auto h-44 w-44 rounded border border-slate-200 bg-white p-2"
                    />
                  )}
                  <div>
                    <p className="text-[11px] font-semibold text-slate-700">Or enter manual key:</p>
                    <code className="mt-1 block break-all rounded bg-white p-2 font-mono text-xs">
                      {setupData.secret}
                    </code>
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-semibold text-slate-800">
                      Enter the 6-digit code from your app to activate:
                    </p>
                    <OtpInput value={totpCode} onChange={setTotpCode} autoFocus={false} />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={totpCode.length !== 6}
                      className="rounded bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Verify &amp; Enable
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSetupData(null);
                        setTotpCode('');
                      }}
                      className="rounded border border-slate-300 bg-white px-4 py-2 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {mfa?.totpEnabled && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => void handlePreferred('TOTP')}
                    disabled={mfa.preferredMfaMethod === 'TOTP'}
                    className="rounded border border-border-hairline px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:bg-emerald-50 disabled:text-emerald-800"
                  >
                    {mfa.preferredMfaMethod === 'TOTP' ? 'Default Method' : 'Set as Default Method'}
                  </button>
                  <form onSubmit={handleDisableTotp} className="space-y-2 border-t border-border-hairline pt-3">
                    <p className="text-xs text-ink-muted">Confirm it is you to remove the authenticator app.</p>
                    <StepUpField method={stepUpMethod} value={disableProof} onChange={setDisableProof} />
                    <button type="submit" className="rounded border border-red-300 px-3.5 py-1.5 text-xs font-semibold text-red-700">
                      Disable Authenticator App
                    </button>
                  </form>
                </div>
              )}
            </section>
          </div>

          {/* Recovery codes */}
          <section className="rounded border border-border-hairline bg-white p-6">
            <h2 className="flex items-center gap-2 border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">
              <KeyRound className="h-4 w-4 text-gold-600" /> Backup Recovery Codes
            </h2>
            <p className="mt-2 text-xs text-ink-muted">
              Unused codes remaining:{' '}
              <strong className="text-navy-900">{mfa?.recoveryCodesRemaining ?? 0}</strong>.
              Generating a new batch invalidates all previous recovery codes.
            </p>
            <form onSubmit={handleRegenerateCodes} className="mt-3 flex flex-wrap items-end gap-3">
              {needsRegenProof && (
                <div className="min-w-[220px] flex-1 max-w-xs">
                  <StepUpField method={stepUpMethod} value={regenProof} onChange={setRegenProof} />
                </div>
              )}
              <button type="submit" className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">
                Generate New Codes
              </button>
            </form>
          </section>
        </div>
      )}

      {tab === 'password' && isPasswordless && (
        <p className="max-w-lg rounded border border-border-hairline bg-white p-6 text-sm text-ink-muted">
          This account signs in with one-time codes sent by email and has no password to change.
        </p>
      )}

      {tab === 'password' && !isPasswordless && (
        <form onSubmit={handleChangePassword} className="max-w-lg space-y-4 rounded border border-border-hairline bg-white p-6">
          <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">
            Change Password
          </h2>
          <p className="text-xs text-ink-muted">
            Changing your password revokes all other active sessions on other devices.
          </p>
          <div>
            <label className="block text-xs font-semibold">Current Password</label>
            <input
              required
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">New Password (min 12 chars, mixed + symbol)</label>
            <input
              required
              type="password"
              minLength={12}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold">Confirm New Password</label>
            <input
              required
              type="password"
              minLength={12}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <button type="submit" className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">
            Update Password
          </button>
        </form>
      )}

      {tab === 'sessions' && (
        <div className="space-y-6">
          <section className="rounded border border-border-hairline bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline px-5 py-3.5">
              <h2 className="text-sm font-bold text-navy-900">Active Sessions</h2>
              {sessions.length > 1 && (
                <button
                  type="button"
                  onClick={() => void handleRevokeOthers()}
                  className="rounded border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  Sign Out All Other Sessions
                </button>
              )}
            </div>
            <div className="divide-y divide-border-hairline">
              {sessions.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs">
                  <div>
                    <div className="font-semibold text-navy-900">
                      {s.deviceLabel}
                      {s.isCurrent && (
                        <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          CURRENT
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-ink-muted">
                      IP: {s.ipAddress || '—'} · Method: {s.authMethod} · Last active: {formatDateTime(s.lastSeenAt)} · Expires: {formatDateTime(s.expiresAt)}
                    </div>
                  </div>
                  {!s.isCurrent && (
                    <button
                      type="button"
                      onClick={() => void handleRevokeSession(s.id)}
                      className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded border border-border-hairline bg-white">
            <h2 className="border-b border-border-hairline px-5 py-3.5 text-sm font-bold text-navy-900">
              Recent Devices
            </h2>
            <div className="divide-y divide-border-hairline">
              {devices.map((d, i) => (
                <div key={i} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
                  <div>
                    <span className="font-semibold text-navy-900">{d.deviceLabel}</span>
                    {d.isCurrent && (
                      <span className="ml-2 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800">
                        THIS DEVICE
                      </span>
                    )}
                    <p className="text-ink-muted">IP: {d.ipAddress || '—'}</p>
                  </div>
                  <div className="text-right text-ink-muted">
                    <div>{d.activeCount} active session(s)</div>
                    <div>Last seen: {formatDateTime(d.lastSeenAt)}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'activity' && (
        <div className="table-wrapper rounded border border-border-hairline bg-white">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border-hairline bg-surface uppercase text-ink-muted">
                <th className="px-4 py-3 font-semibold">Event</th>
                <th className="px-4 py-3 font-semibold">Outcome</th>
                <th className="px-4 py-3 font-semibold">Device</th>
                <th className="px-4 py-3 font-semibold">IP</th>
                <th className="px-4 py-3 font-semibold">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {activity.map((ev) => (
                <tr key={ev.id}>
                  <td className="px-4 py-3 font-mono font-semibold text-navy-900">{ev.action}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                        ev.outcome === 'SUCCESS'
                          ? 'bg-emerald-100 text-emerald-800'
                          : ev.outcome === 'DENIED'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {ev.outcome}
                    </span>
                  </td>
                  <td className="px-4 py-3">{ev.deviceLabel}</td>
                  <td className="px-4 py-3 font-mono">{ev.ipAddress || '—'}</td>
                  <td className="px-4 py-3 text-ink-muted">{formatDateTime(ev.createdAt)}</td>
                </tr>
              ))}
              {activity.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-ink-muted">
                    No authentication events recorded yet.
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
