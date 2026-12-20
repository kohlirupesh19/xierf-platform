'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { apiRequest, ApiError } from '@/lib/api';

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setStatus(null);
    try {
      const res = await apiRequest<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, newPassword }),
      });
      setStatus(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-4 py-12">
      <div className="w-full max-w-md rounded border border-slate-700 bg-white p-8 shadow-2xl">
        <h1 className="text-xl font-bold text-navy-900">Set New Password</h1>
        <p className="mt-1 text-xs text-ink-muted">
          Use at least 12 characters with uppercase, lowercase, number, and symbol.
        </p>

        {!token && (
          <div className="mt-4 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            No reset token found in the URL. Request a new password reset link.
          </div>
        )}
        {status && (
          <div role="status" className="mt-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            {status}{' '}
            <Link href="/login" className="font-semibold underline">Sign in now</Link>.
          </div>
        )}
        {error && (
          <div role="alert" className="mt-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="new-pw" className="block text-sm font-medium text-navy-900">
              New Password
            </label>
            <input
              id="new-pw"
              type="password"
              required
              autoComplete="new-password"
              minLength={12}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 w-full rounded border border-slate-400 px-3 py-2.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="confirm-pw" className="block text-sm font-medium text-navy-900">
              Confirm New Password
            </label>
            <input
              id="confirm-pw"
              type="password"
              required
              autoComplete="new-password"
              minLength={12}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="mt-1 w-full rounded border border-slate-400 px-3 py-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || !token}
            className="w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
          >
            {submitting ? 'Updating…' : 'Update Password'}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-navy-950" />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
