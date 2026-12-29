'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { apiRequest, ApiError, setCsrfToken } from '@/lib/api';
import { useAuth } from '@/components/AuthContext';
import { SessionEndedNotice } from '@/components/SessionEndedNotice';
import { getHomeForRoles } from '@/lib/role-routing';

interface LoginResponse {
  requiresEmailVerification?: boolean;
  email?: string;
  maskedEmail?: string;
  message?: string;
  requiresMfa?: boolean;
  requiresTwoFactor?: boolean;
  challengeId?: string;
  csrfToken?: string;
}

export default function LoginPage() {
  const router = useRouter();
  const { refresh } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<LoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          rememberMe,
        }),
      });

      if (res.requiresEmailVerification && res.email) {
        router.push(`/verify-email?email=${encodeURIComponent(res.email)}&from=login`);
        return;
      }

      if (res.requiresMfa || res.requiresTwoFactor) {
        if (typeof window !== 'undefined') {
          sessionStorage.setItem('xierf_login_origin', '/login');
          sessionStorage.removeItem('xierf_post_login_redirect');
        }
        router.push('/verify-otp');
        return;
      }

      if (res.csrfToken) setCsrfToken(res.csrfToken);
      const me = await refresh();
      router.replace(me ? getHomeForRoles(me.roles) : '/');
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to sign in. Please verify connectivity and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-slate-700 bg-white p-8 shadow-2xl">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-navy-900 text-gold-500">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-navy-900">
            XIERF Management Dashboard
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            Sign in with your dashboard account. Verification happens securely inside this portal.
          </p>
        </div>

        <SessionEndedNotice />
        {error && (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-5 rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-identifier" className="block text-sm font-medium text-navy-900">
              Email Address or Username
            </label>
            <input
              id="login-identifier"
              name="identifier"
              type="text"
              required
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="name@xierf.org"
              className="mt-1 w-full rounded border border-slate-400 px-3 py-2.5 text-sm text-ink focus:border-navy-900 focus:outline-none focus:ring-2 focus:ring-gold-500/30"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="login-password" className="block text-sm font-medium text-navy-900">
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-slate-brand hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative mt-1">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded border border-slate-400 px-3 py-2.5 pr-11 text-sm text-ink focus:border-navy-900 focus:outline-none focus:ring-2 focus:ring-gold-500/30"
              />
              <button
                type="button"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:text-navy-900"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-muted">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-gold-500"
            />
            <span>Remember this device (subject to session policy)</span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-800 disabled:opacity-60"
          >
            {submitting ? 'Verifying credentials…' : 'Continue'}
          </button>
        </form>

        <div className="mt-6 flex items-center justify-center gap-1.5 rounded bg-slate-50 px-3 py-2 text-[11px] text-ink-muted">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>Protected by first-party Email OTP &amp; optional TOTP verification</span>
        </div>

        <p className="mt-4 text-center text-xs text-ink-muted">
          No public registration. Accounts are provisioned by a Super Administrator.
        </p>
      </div>
    </div>
  );
}
