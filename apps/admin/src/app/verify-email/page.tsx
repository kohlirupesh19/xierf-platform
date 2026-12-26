'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { MailCheck, RefreshCw } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { OtpInput } from '@/components/OtpInput';

function VerifyEmailInner() {
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get('email') || '');
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(params.get('from') === 'login' ? 60 : 0);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [verified, setVerified] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(
    params.get('from') === 'login'
      ? 'Your email address is not yet verified. If SMTP is configured, a 6-digit verification code was sent to your inbox.'
      : null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  async function handleVerify(overrideCode?: string) {
    const cleanCode = (overrideCode ?? code).trim();
    if (!email.trim() || cleanCode.length !== 6) return;
    setError(null);
    setStatusMsg(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ verified: boolean; message: string }>('/auth/email/verify', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase(), code: cleanCode }),
      });
      setVerified(res.verified);
      setStatusMsg(res.message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
      setCode('');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSend() {
    if (!email.trim() || cooldown > 0 || resending) return;
    setError(null);
    setStatusMsg(null);
    setResending(true);
    try {
      const res = await apiRequest<{ message: string }>('/auth/email/send-verification', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      setStatusMsg(res.message);
      setCooldown(60);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send verification email.');
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-slate-700 bg-white p-8 shadow-2xl">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-navy-900 text-gold-500">
            <MailCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-navy-900">Verify Email Address</h1>
          <p className="mt-1 text-xs text-ink-muted">
            Confirm ownership of your registered email before signing in.
          </p>
        </div>

        {error && (
          <div role="alert" className="mt-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </div>
        )}
        {statusMsg && (
          <div role="status" className="mt-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            {statusMsg}
          </div>
        )}

        {verified ? (
          <Link
            href="/login"
            className="mt-6 block w-full rounded bg-navy-900 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-navy-800"
          >
            Continue to Sign In
          </Link>
        ) : (
          <div className="mt-6 space-y-5">
            <div>
              <label htmlFor="verify-email-addr" className="block text-sm font-medium text-navy-900">
                Email Address
              </label>
              <input
                id="verify-email-addr"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded border border-slate-400 px-3 py-2.5 text-sm"
              />
            </div>

            <OtpInput
              value={code}
              onChange={setCode}
              onComplete={(full) => void handleVerify(full)}
              disabled={submitting}
              autoFocus={Boolean(email)}
            />

            <button
              type="button"
              onClick={() => void handleVerify()}
              disabled={submitting || !email.trim() || code.length !== 6}
              className="w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-50"
            >
              {submitting ? 'Verifying…' : 'Verify Email'}
            </button>

            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={resending || cooldown > 0 || !email.trim()}
              className="flex w-full items-center justify-center gap-1.5 rounded border border-slate-300 px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} />
              {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Send verification code'}
            </button>
          </div>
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

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-navy-950" />}>
      <VerifyEmailInner />
    </Suspense>
  );
}
