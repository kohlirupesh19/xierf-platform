'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { API_URL, apiRequest, ApiError, setCsrfToken } from '@/lib/api';
import { useAuth } from '@/components/AuthContext';

interface OidcStatus {
  oidcEnabled: boolean;
  provider: string;
  requireMfa: boolean;
  legacyLoginEnabled: boolean;
  loginUrl: string | null;
}

export default function LoginPage() {
  const router = useRouter();
  const { refresh } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [needs2fa, setNeeds2fa] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oidcStatus, setOidcStatus] = useState<OidcStatus>({
    oidcEnabled: false,
    provider: 'authentik',
    requireMfa: true,
    legacyLoginEnabled: true,
    loginUrl: null,
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const oidcError = params.get('oidc_error');
      if (oidcError) {
        setError(oidcError);
      }
    }

    let cancelled = false;
    void apiRequest<OidcStatus>('/auth/oidc/status')
      .then((status) => {
        if (!cancelled) setOidcStatus(status);
      })
      .catch(() => {
        // Leave legacy fallback visible if status probe fails; API still enforces backend policy.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        requiresTwoFactor: boolean;
        csrfToken?: string;
      }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          ...(needs2fa && totpCode ? { totpCode } : {}),
        }),
      });

      if (res.requiresTwoFactor) {
        setNeeds2fa(true);
        setSubmitting(false);
        return;
      }

      if (res.csrfToken) setCsrfToken(res.csrfToken);
      await refresh();
      router.replace('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in. Check API connectivity.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-4 py-12">
      <div className="w-full max-w-md rounded border border-slate-700 bg-white p-8 shadow-2xl">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded bg-navy-900 text-gold-500">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-navy-900">
            XIERF Management Dashboard
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            Authorized editorial and administrative personnel only.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            aria-live="assertive"
            className="mt-5 rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        {oidcStatus.oidcEnabled && oidcStatus.loginUrl && (
          <div className="mt-6">
            <a
              href={`${API_URL}${oidcStatus.loginUrl}`}
              className="flex w-full items-center justify-center gap-2 rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-800"
            >
              <KeyRound className="h-4 w-4 text-gold-500" aria-hidden="true" />
              Sign in with authentik SSO (Email OTP MFA)
            </a>
            {oidcStatus.requireMfa && (
              <p className="mt-2 text-center text-[11px] text-ink-muted">
                Multi-factor authentication via Email OTP is enforced by the server.
              </p>
            )}
          </div>
        )}

        {oidcStatus.oidcEnabled && oidcStatus.legacyLoginEnabled && (
          <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-ink-muted">
            <span className="h-px flex-1 bg-slate-200" />
            <span>or legacy admin login</span>
            <span className="h-px flex-1 bg-slate-200" />
          </div>
        )}

        {oidcStatus.legacyLoginEnabled && (
          <form onSubmit={handleSubmit} className={oidcStatus.oidcEnabled ? 'space-y-4' : 'mt-6 space-y-4'}>
            <div>
              <label htmlFor="login-email" className="block text-sm font-medium text-navy-900">
                Email Address
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                required
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={needs2fa}
                className="mt-1 w-full rounded border border-slate-400 px-3 py-2.5 text-sm text-ink disabled:bg-slate-100"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="login-password" className="block text-sm font-medium text-navy-900">
                  Password
                </label>
                <Link href="/forgot-password" className="text-xs font-medium text-slate-brand hover:underline">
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
                  disabled={needs2fa}
                  className="w-full rounded border border-slate-400 px-3 py-2.5 pr-11 text-sm text-ink disabled:bg-slate-100"
                />
                <button
                  type="button"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-navy-900"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {needs2fa && (
              <div className="rounded border border-blue-200 bg-blue-50 p-3.5">
                <label htmlFor="login-totp" className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
                  <ShieldCheck className="h-4 w-4 text-slate-brand" aria-hidden="true" />
                  Authenticator Code (6 digits)
                </label>
                <input
                  id="login-totp"
                  name="totpCode"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="mt-2 w-full rounded border border-slate-400 bg-white px-3 py-2 text-center font-mono text-lg tracking-[0.4em]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-navy-800 disabled:opacity-60"
            >
              {submitting ? 'Signing in…' : needs2fa ? 'Verify & Sign In' : 'Sign In'}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-xs text-ink-muted">
          No public registration is available. Administrator accounts are provisioned by a Super Administrator.
        </p>
      </div>
    </div>
  );
}
