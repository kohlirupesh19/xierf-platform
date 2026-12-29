'use client';

import { useEffect, useState } from 'react';
import { ArrowLeft, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiRequest, ApiError, setCsrfToken } from '@/lib/api';
import { ACCOUNT_NOT_LOADED_MESSAGE } from '@/lib/post-login';
import { useAuth } from '@/components/AuthContext';
import { SessionEndedNotice } from '@/components/SessionEndedNotice';
import { OtpInput } from '@/components/OtpInput';

function formatTimer(seconds: number): string {
  const s = Math.max(0, seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export default function PlatformAdminPasswordlessLoginPage() {
  const { refresh } = useAuth();

  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [code, setCode] = useState('');
  const [expiresLeft, setExpiresLeft] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (step !== 'otp') return;
    const t = setInterval(() => {
      setExpiresLeft((s) => Math.max(0, s - 1));
      setCooldownLeft((c) => Math.max(0, c - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [step]);

  async function requestOtp(isResend = false) {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return;
    setError(null);
    setStatusMsg(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        sent: boolean;
        challengeId: string | null;
        maskedEmail: string;
        expiresInSeconds: number;
        resendCooldownSeconds: number;
        message: string;
      }>('/auth/super-admin/request-otp', {
        method: 'POST',
        body: JSON.stringify({ email: cleanEmail }),
      });
      setChallengeId(res.challengeId);
      setMaskedEmail(res.maskedEmail);
      setExpiresLeft(res.expiresInSeconds);
      setCooldownLeft(res.resendCooldownSeconds);
      setCode('');
      setStep('otp');
      setStatusMsg(
        isResend ? 'A fresh 6-digit verification code has been requested.' : res.message,
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to send verification code. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function verifyOtp(overrideCode?: string) {
    const cleanCode = (overrideCode ?? code).trim();
    if (cleanCode.length !== 6 || submitting) return;
    setError(null);
    setStatusMsg(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ verified: boolean; csrfToken: string }>(
        '/auth/super-admin/verify-otp',
        {
          method: 'POST',
          body: JSON.stringify({
            ...(challengeId ? { challengeId } : {}),
            code: cleanCode,
          }),
        },
      );
      if (res.csrfToken) setCsrfToken(res.csrfToken);
      // AuthProvider opens the console once the account is loaded.
      if (!(await refresh())) setError(ACCOUNT_NOT_LOADED_MESSAGE);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
      setCode('');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-slate-700 bg-white p-8 shadow-2xl">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-navy-900 text-gold-500">
            <Mail className="h-6 w-6" aria-hidden="true" />
          </div>
          <span className="mt-3 inline-block rounded bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-navy-900">
            Protected · Passwordless Email OTP
          </span>
          <h1 className="mt-2 text-xl font-bold text-navy-900">
            XIERF Super Admin Console
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            {step === 'email'
              ? 'Enter your authorized Super Admin email address to receive a one-time verification code.'
              : `Enter the 6-digit verification code sent to ${maskedEmail}.`}
          </p>
        </div>

        <SessionEndedNotice />
        {error && (
          <div role="alert" aria-live="assertive" className="mt-5 rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
            {error}
          </div>
        )}
        {statusMsg && (
          <div role="status" className="mt-5 rounded border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900">
            {statusMsg}
          </div>
        )}

        {step === 'email' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void requestOtp(false);
            }}
            className="mt-6 space-y-4"
          >
            <div>
              <label htmlFor="sa-email" className="block text-sm font-medium text-navy-900">
                Authorized Email Address
              </label>
              <input
                id="sa-email"
                type="email"
                required
                autoFocus
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@domain.com"
                className="mt-1 w-full rounded border border-slate-400 px-3 py-2.5 text-sm text-ink focus:border-navy-900 focus:outline-none focus:ring-2 focus:ring-gold-500/30"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !email.trim()}
              className="w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-800 disabled:opacity-60"
            >
              {submitting ? 'Sending verification code…' : 'Send Verification Code'}
            </button>
          </form>
        ) : (
          <div className="mt-6 space-y-5">
            <OtpInput
              value={code}
              onChange={setCode}
              onComplete={(full) => void verifyOtp(full)}
              disabled={submitting || expiresLeft === 0}
            />

            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                Single-use · No password
              </span>
              <span className={expiresLeft <= 30 ? 'font-semibold text-red-700' : ''}>
                {expiresLeft > 0 ? `Expires in ${formatTimer(expiresLeft)}` : 'Code expired'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void verifyOtp()}
              disabled={submitting || code.length !== 6 || expiresLeft === 0}
              className="w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-800 disabled:opacity-50"
            >
              {submitting ? 'Verifying…' : 'Verify & Access Console'}
            </button>

            <button
              type="button"
              onClick={() => void requestOtp(true)}
              disabled={submitting || cooldownLeft > 0}
              className="flex w-full items-center justify-center gap-1.5 rounded border border-slate-300 px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${submitting ? 'animate-spin' : ''}`} />
              {cooldownLeft > 0 ? `Resend code in ${cooldownLeft}s` : 'Resend OTP'}
            </button>

            <button
              type="button"
              onClick={() => {
                setStep('email');
                setCode('');
                setError(null);
                setStatusMsg(null);
              }}
              className="inline-flex w-full items-center justify-center gap-1 text-xs font-medium text-ink-muted hover:text-navy-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Use a different email
            </button>
          </div>
        )}

        <div className="mt-6 flex items-center justify-center gap-1.5 rounded bg-slate-50 px-3 py-2 text-[11px] text-ink-muted">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
          <span>Password authentication is permanently disabled for Super Admins.</span>
        </div>
      </div>
    </div>
  );
}
