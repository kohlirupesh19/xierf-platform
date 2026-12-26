'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { apiRequest, ApiError } from '@/lib/api';

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setStatus(null);
    const normalized = email.trim().toLowerCase();
    try {
      const res = await apiRequest<{ message: string; smtpConfigured: boolean }>(
        '/auth/password/forgot',
        { method: 'POST', body: JSON.stringify({ email: normalized }) },
      );
      if (res.smtpConfigured) {
        router.push(`/reset-password?email=${encodeURIComponent(normalized)}&sent=1`);
        return;
      }
      setStatus(
        `${res.message} (Note: SMTP is not configured in this environment yet — configure SMTP_HOST in the API .env to deliver reset codes.)`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Request failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-slate-700 bg-white p-8 shadow-2xl">
        <h1 className="text-xl font-bold text-navy-900">Reset Account Password</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Enter your registered email address to receive a single-use 6-digit password reset code.
          MFA remains required when you sign in after resetting your password.
        </p>

        {status && (
          <div role="status" className="mt-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            {status}
          </div>
        )}
        {error && (
          <div role="alert" className="mt-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="forgot-email" className="block text-sm font-medium text-navy-900">
              Email Address
            </label>
            <input
              id="forgot-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded border border-slate-400 px-3 py-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
          >
            {submitting ? 'Sending code…' : 'Send Reset Code'}
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between text-xs">
          <Link href="/login" className="font-medium text-slate-brand hover:underline">
            &larr; Back to sign in
          </Link>
          <Link href="/reset-password" className="text-ink-muted hover:text-navy-900 hover:underline">
            Already have a code?
          </Link>
        </div>
      </div>
    </div>
  );
}
