'use client';

import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/components/AuthContext';
import { apiRequest, ApiError } from '@/lib/api';

export default function AccountSecurityPage() {
  const { user, refresh } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [setupData, setSetupData] = useState<{ secret: string; otpAuthUri: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [disablePassword, setDisablePassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      const res = await apiRequest<{ message: string }>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setMessage(res.message);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Password change failed');
    }
  }

  async function startTotp() {
    setError(null);
    try {
      const data = await apiRequest<{ secret: string; otpAuthUri: string }>('/auth/totp/setup', {
        method: 'POST',
      });
      setSetupData(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not initiate 2FA setup');
    }
  }

  async function confirmTotp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/auth/totp/enable', {
        method: 'POST',
        body: JSON.stringify({ code: totpCode }),
      });
      setSetupData(null);
      setTotpCode('');
      setMessage('Two-factor authentication enabled.');
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed');
    }
  }

  async function handleDisableTotp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/auth/totp/disable', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: disablePassword }),
      });
      setDisablePassword('');
      setMessage('Two-factor authentication disabled.');
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to disable 2FA');
    }
  }

  return (
    <DashboardShell title="Account & Security" breadcrumb="Profile">
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {message && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{message}</div>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form onSubmit={handleChangePassword} className="rounded border border-border-hairline bg-white p-6 space-y-4">
          <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">Change Password</h2>
          <div>
            <label className="block text-xs font-semibold">Current Password</label>
            <input required type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold">New Password (min 12 chars, mixed + symbol)</label>
            <input required type="password" minLength={12} autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <button type="submit" className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">Update Password</button>
        </form>

        <section className="rounded border border-border-hairline bg-white p-6 space-y-4">
          <h2 className="flex items-center gap-2 border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">
            <ShieldCheck className="h-4 w-4 text-gold-600" /> Two-Factor Authentication (TOTP)
          </h2>
          <p className="text-xs text-ink-muted">
            Status: <strong className="text-navy-900">{user?.twoFactorEnabled ? 'Enabled' : 'Not enabled'}</strong>
          </p>

          {!user?.twoFactorEnabled && !setupData && (
            <button type="button" onClick={() => void startTotp()} className="rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white">
              Set Up Authenticator App
            </button>
          )}

          {setupData && (
            <form onSubmit={confirmTotp} className="space-y-3 rounded border border-blue-200 bg-blue-50 p-4">
              <p className="text-xs text-slate-800">
                Add this Base32 key to your authenticator app (e.g., Google Authenticator, 1Password, Authy):
              </p>
              <code className="block break-all rounded bg-white p-2 font-mono text-xs">{setupData.secret}</code>
              <div>
                <label className="block text-xs font-semibold">Enter 6-digit verification code</label>
                <input required pattern="\d{6}" maxLength={6} value={totpCode} onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))} className="mt-1 w-full rounded border border-slate-300 bg-white px-3 py-2 font-mono text-sm" />
              </div>
              <button type="submit" className="rounded bg-emerald-700 px-4 py-2 text-xs font-semibold text-white">Verify &amp; Enable 2FA</button>
            </form>
          )}

          {user?.twoFactorEnabled && (
            <form onSubmit={handleDisableTotp} className="space-y-3 border-t border-border-hairline pt-4">
              <label className="block text-xs font-semibold">Confirm Current Password to Disable 2FA</label>
              <input required type="password" value={disablePassword} onChange={(e) => setDisablePassword(e.target.value)} className="w-full rounded border border-slate-300 px-3 py-2 text-sm" />
              <button type="submit" className="rounded border border-red-300 px-4 py-2 text-xs font-semibold text-red-700">Disable 2FA</button>
            </form>
          )}
        </section>
      </div>
    </DashboardShell>
  );
}
