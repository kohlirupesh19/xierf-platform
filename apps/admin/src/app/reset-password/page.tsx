'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { OtpInput } from '@/components/OtpInput';

function scorePassword(pw: string): { score: number; label: string; color: string } {
  let score = 0;
  if (pw.length >= 12) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/[0-9]/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (pw.length >= 16) score += 1;
  if (score <= 2) return { score, label: 'Weak', color: 'bg-red-500' };
  if (score === 3) return { score, label: 'Fair', color: 'bg-amber-500' };
  if (score === 4) return { score, label: 'Strong', color: 'bg-emerald-500' };
  return { score, label: 'Very strong', color: 'bg-emerald-700' };
}

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const urlToken = searchParams.get('token') || '';
  const sentNotice = searchParams.get('sent') === '1';

  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [status, setStatus] = useState<string | null>(
    sentNotice
      ? 'If an active account exists for that email, a 6-digit password reset code has been sent.'
      : null,
  );
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const strength = useMemo(() => scorePassword(newPassword), [newPassword]);
  const isOtpMode = !urlToken;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    const token = urlToken || otpCode.trim();
    if (isOtpMode && token.length !== 6) {
      setError('Enter the 6-digit code sent to your email.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setStatus(null);
    try {
      const res = await apiRequest<{ message: string }>('/auth/password/reset', {
        method: 'POST',
        body: JSON.stringify({
          token,
          ...(isOtpMode ? { email: email.trim().toLowerCase() } : {}),
          newPassword,
        }),
      });
      setDone(true);
      setStatus(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-slate-700 bg-white p-8 shadow-2xl">
        <h1 className="text-xl font-bold text-navy-900">Set New Password</h1>
        <p className="mt-1 text-xs text-ink-muted">
          Minimum 12 characters with uppercase, lowercase, number, and special character.
          Previous passwords cannot be reused.
        </p>

        {status && (
          <div role="status" className="mt-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            {status}{' '}
            {done && (
              <Link href="/login" className="font-semibold underline">
                Sign in now
              </Link>
            )}
          </div>
        )}
        {error && (
          <div role="alert" className="mt-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </div>
        )}

        {!done && (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {isOtpMode && (
              <>
                <div>
                  <label htmlFor="reset-email" className="block text-sm font-medium text-navy-900">
                    Account Email Address
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-400 px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <p className="mb-2 text-sm font-medium text-navy-900">6-Digit Reset Code</p>
                  <OtpInput value={otpCode} onChange={setOtpCode} autoFocus={Boolean(email)} />
                </div>
              </>
            )}

            <div>
              <label htmlFor="new-pw" className="block text-sm font-medium text-navy-900">
                New Password
              </label>
              <div className="relative mt-1">
                <input
                  id="new-pw"
                  type={showPw ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  minLength={12}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded border border-slate-400 px-3 py-2.5 pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-navy-900"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {newPassword && (
                <div className="mt-2">
                  <div className="h-1.5 w-full overflow-hidden rounded bg-slate-200">
                    <div
                      className={`h-full transition-all ${strength.color}`}
                      style={{ width: `${(strength.score / 5) * 100}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-ink-muted">Strength: {strength.label}</p>
                </div>
              )}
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
              disabled={submitting || (isOtpMode && otpCode.length !== 6)}
              className="w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
            >
              {submitting ? 'Updating password…' : 'Update Password'}
            </button>
          </form>
        )}

        <div className="mt-5 text-center text-xs">
          <Link href="/login" className="font-medium text-slate-brand hover:underline">
            &larr; Back to sign in
          </Link>
        </div>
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
