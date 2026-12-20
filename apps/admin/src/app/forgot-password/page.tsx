'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiRequest, ApiError } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setStatus(null);
    try {
      const res = await apiRequest<{ message: string; smtpConfigured: boolean }>(
        '/auth/forgot-password',
        { method: 'POST', body: JSON.stringify({ email }) },
      );
      setStatus(
        res.smtpConfigured
          ? res.message
          : `${res.message} (Note: SMTP is not configured in this environment yet — configure SMTP_HOST in the API .env to deliver reset emails.)`,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Request failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-4 py-12">
      <div className="w-full max-w-md rounded border border-slate-700 bg-white p-8 shadow-2xl">
        <h1 className="text-xl font-bold text-navy-900">Reset Administrator Password</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Enter your administrator email address to receive a single-use password reset link valid for 30 minutes.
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
            {submitting ? 'Sending…' : 'Send Reset Link'}
          </button>
        </form>

        <div className="mt-5 text-center text-xs">
          <Link href="/login" className="font-medium text-slate-brand hover:underline">
            &larr; Back to sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
