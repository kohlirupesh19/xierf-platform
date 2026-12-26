'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, KeyRound, Mail, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import { apiRequest, ApiError, setCsrfToken } from '@/lib/api';
import { useAuth } from '@/components/AuthContext';
import { resolveAuthorizedRedirect } from '@/lib/role-routing';
import { OtpInput } from '@/components/OtpInput';

interface ChallengeState {
  challengeId: string;
  method: 'EMAIL_OTP' | 'TOTP';
  availableMethods: Array<'EMAIL_OTP' | 'TOTP'>;
  maskedEmail: string;
  expiresInSeconds: number;
  attemptsRemaining: number;
  resendCooldownSeconds: number;
  recoveryCodesAvailable: boolean;
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export default function VerifyOtpPage() {
  const router = useRouter();
  const { refresh } = useAuth();

  const [challenge, setChallenge] = useState<ChallengeState | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'EMAIL_OTP' | 'TOTP' | 'RECOVERY_CODE'>('EMAIL_OTP');
  const [code, setCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadChallenge = useCallback(async () => {
    try {
      const data = await apiRequest<ChallengeState>('/auth/challenge');
      setChallenge(data);
      setMode(data.method);
      setSecondsLeft(data.expiresInSeconds);
      setCooldownLeft(data.resendCooldownSeconds);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No active verification session found. Please sign in again.',
      );
      setChallenge(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChallenge();
  }, [loadChallenge]);

  useEffect(() => {
    if (loading || !challenge) return;
    const t = setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1));
      setCooldownLeft((c) => Math.max(0, c - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [loading, challenge]);

  const submitVerification = useCallback(
    async (overrideCode?: string) => {
      if (!challenge || submitting) return;
      const payloadCode = (
        mode === 'RECOVERY_CODE' ? recoveryCode.trim() : (overrideCode ?? code).trim()
      );
      if (mode !== 'RECOVERY_CODE' && !/^\d{6}$/.test(payloadCode)) return;
      if (mode === 'RECOVERY_CODE' && payloadCode.length < 8) {
        setError('Enter a valid recovery code.');
        return;
      }

      setError(null);
      setStatusMsg(null);
      setSubmitting(true);
      try {
        const res = await apiRequest<{ verified: boolean; csrfToken: string }>(
          '/auth/verify-email-otp',
          {
            method: 'POST',
            body: JSON.stringify({
              challengeId: challenge.challengeId,
              code: payloadCode,
              method: mode,
            }),
          },
        );
        if (res.csrfToken) setCsrfToken(res.csrfToken);
        const me = await refresh();
        let saved: string | null = null;
        if (typeof window !== 'undefined') {
          saved = sessionStorage.getItem('xierf_post_login_redirect');
          sessionStorage.removeItem('xierf_post_login_redirect');
          sessionStorage.removeItem('xierf_login_origin');
        }
        const target = me
          ? resolveAuthorizedRedirect(me.roles, saved)
          : saved && saved.startsWith('/')
            ? saved
            : '/';
        router.replace(target);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Verification failed.');
        setCode('');
        // Refresh challenge metadata (attempts remaining)
        if (err instanceof ApiError && err.status === 429) {
          setChallenge(null);
        } else {
          void apiRequest<ChallengeState>('/auth/challenge')
            .then((c) => setChallenge(c))
            .catch(() => setChallenge(null));
        }
      } finally {
        setSubmitting(false);
      }
    },
    [challenge, code, mode, recoveryCode, refresh, router, submitting],
  );

  async function handleResend() {
    if (!challenge || cooldownLeft > 0 || resending) return;
    setResending(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await apiRequest<{
        sent: boolean;
        expiresInSeconds: number;
        resendCooldownSeconds: number;
      }>('/auth/resend-email-otp', {
        method: 'POST',
        body: JSON.stringify({ challengeId: challenge.challengeId }),
      });
      setMode('EMAIL_OTP');
      setCode('');
      setSecondsLeft(res.expiresInSeconds);
      setCooldownLeft(res.resendCooldownSeconds);
      setStatusMsg('A fresh 6-digit verification code has been emailed to you.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to resend code.');
    } finally {
      setResending(false);
    }
  }

  async function handleSwitchMethod(target: 'EMAIL_OTP' | 'TOTP') {
    setError(null);
    setStatusMsg(null);
    setCode('');
    if (target === 'TOTP') {
      try {
        await apiRequest('/auth/mfa/switch-method', {
          method: 'POST',
          body: JSON.stringify({ method: 'TOTP' }),
        });
        setMode('TOTP');
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Unable to switch method.');
      }
    } else {
      try {
        const res = await apiRequest<{ expiresInSeconds: number; resendCooldownSeconds: number }>(
          '/auth/mfa/switch-method',
          { method: 'POST', body: JSON.stringify({ method: 'EMAIL_OTP' }) },
        );
        setMode('EMAIL_OTP');
        setSecondsLeft(res.expiresInSeconds);
        setCooldownLeft(res.resendCooldownSeconds);
        setStatusMsg('A verification code was sent to your email address.');
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Unable to send Email OTP.');
      }
    }
  }

  async function handleChangeAccount() {
    await apiRequest('/auth/challenge/cancel', { method: 'POST' }).catch(() => undefined);
    let origin = '/login';
    if (typeof window !== 'undefined') {
      const savedOrigin = sessionStorage.getItem('xierf_login_origin');
      if (savedOrigin && savedOrigin.startsWith('/') && !savedOrigin.startsWith('//')) {
        origin = savedOrigin;
      }
      sessionStorage.removeItem('xierf_login_origin');
      sessionStorage.removeItem('xierf_post_login_redirect');
    }
    router.replace(origin);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-navy-950 text-sm text-slate-300">
        Loading verification step…
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-slate-700 bg-white p-8 shadow-2xl">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-navy-900 text-gold-500">
            {mode === 'TOTP' ? (
              <Smartphone className="h-6 w-6" aria-hidden="true" />
            ) : mode === 'RECOVERY_CODE' ? (
              <KeyRound className="h-6 w-6" aria-hidden="true" />
            ) : (
              <Mail className="h-6 w-6" aria-hidden="true" />
            )}
          </div>
          <h1 className="mt-4 text-xl font-bold text-navy-900">
            {mode === 'TOTP'
              ? 'Enter Authenticator Code'
              : mode === 'RECOVERY_CODE'
                ? 'Use a Recovery Code'
                : 'Verify Your Sign-In'}
          </h1>
          {challenge && (
            <p className="mt-1.5 text-xs text-ink-muted">
              {mode === 'EMAIL_OTP'
                ? `Enter the 6-digit code sent to ${challenge.maskedEmail}.`
                : mode === 'TOTP'
                  ? 'Open your authenticator app and enter the current 6-digit code.'
                  : 'Enter one of your single-use backup recovery codes.'}
            </p>
          )}
        </div>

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

        {!challenge ? (
          <button
            type="button"
            onClick={() => void handleChangeAccount()}
            className="mt-6 w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800"
          >
            Return to Sign In
          </button>
        ) : (
          <div className="mt-6 space-y-5">
            {mode === 'RECOVERY_CODE' ? (
              <div>
                <label htmlFor="recovery-code" className="block text-sm font-medium text-navy-900">
                  Recovery Code
                </label>
                <input
                  id="recovery-code"
                  type="text"
                  autoFocus
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
                  placeholder="XXXXX-XXXXX"
                  className="mt-1 w-full rounded border border-slate-400 px-3 py-2.5 text-center font-mono text-base tracking-widest"
                />
              </div>
            ) : (
              <OtpInput
                value={code}
                onChange={setCode}
                onComplete={(full) => void submitVerification(full)}
                disabled={submitting || secondsLeft === 0}
              />
            )}

            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                {challenge.attemptsRemaining} attempt(s) left
              </span>
              {mode === 'EMAIL_OTP' && (
                <span className={secondsLeft <= 30 ? 'font-semibold text-red-700' : ''}>
                  {secondsLeft > 0 ? `Expires in ${formatTimer(secondsLeft)}` : 'Code expired'}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => void submitVerification()}
              disabled={
                submitting ||
                (mode === 'RECOVERY_CODE' ? recoveryCode.trim().length < 8 : code.length !== 6) ||
                (mode === 'EMAIL_OTP' && secondsLeft === 0)
              }
              className="w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-800 disabled:opacity-50"
            >
              {submitting ? 'Verifying…' : 'Verify & Access Dashboard'}
            </button>

            {mode === 'EMAIL_OTP' && challenge.availableMethods.includes('EMAIL_OTP') && (
              <button
                type="button"
                onClick={() => void handleResend()}
                disabled={cooldownLeft > 0 || resending}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-slate-300 px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${resending ? 'animate-spin' : ''}`} />
                {cooldownLeft > 0
                  ? `Resend code in ${cooldownLeft}s`
                  : resending
                    ? 'Sending new code…'
                    : 'Resend verification code'}
              </button>
            )}

            <div className="space-y-2 border-t border-slate-200 pt-4 text-center text-xs">
              {challenge.availableMethods.includes('TOTP') && mode !== 'TOTP' && (
                <button
                  type="button"
                  onClick={() => void handleSwitchMethod('TOTP')}
                  className="block w-full font-medium text-slate-brand hover:underline"
                >
                  Use authenticator app instead
                </button>
              )}
              {challenge.availableMethods.includes('EMAIL_OTP') && mode !== 'EMAIL_OTP' && (
                <button
                  type="button"
                  onClick={() => void handleSwitchMethod('EMAIL_OTP')}
                  className="block w-full font-medium text-slate-brand hover:underline"
                >
                  Send a code to my email instead
                </button>
              )}
              {challenge.recoveryCodesAvailable && mode !== 'RECOVERY_CODE' && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('RECOVERY_CODE');
                  }}
                  className="block w-full font-medium text-ink-muted hover:text-navy-900 hover:underline"
                >
                  Use a backup recovery code
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleChangeAccount()}
                className="inline-flex items-center gap-1 pt-1 font-medium text-ink-muted hover:text-navy-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Change account
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
