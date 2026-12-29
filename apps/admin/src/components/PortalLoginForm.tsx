'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { apiRequest, ApiError, setCsrfToken } from '@/lib/api';
import { useAuth } from '@/components/AuthContext';
import { SessionEndedNotice } from '@/components/SessionEndedNotice';
import { resolveAuthorizedRedirect } from '@/lib/role-routing';

export interface PortalLoginConfig {
  portalTitle: string;
  portalSubtitle: string;
  badge: string;
  defaultRedirect: string;
  registerHref?: string;
  registerLabel?: string;
  showUsernameRecovery?: boolean;
}

export function PortalLoginForm({ config }: { config: PortalLoginConfig }) {
  const router = useRouter();
  const pathname = usePathname();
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
      const res = await apiRequest<{
        requiresEmailVerification?: boolean;
        email?: string;
        requiresMfa?: boolean;
        requiresTwoFactor?: boolean;
        csrfToken?: string;
      }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password, rememberMe }),
      });

      if (res.requiresEmailVerification && res.email) {
        router.push(`/verify-email?email=${encodeURIComponent(res.email)}&from=login`);
        return;
      }

      if (res.requiresMfa || res.requiresTwoFactor) {
        if (typeof window !== 'undefined') {
          sessionStorage.setItem('xierf_post_login_redirect', config.defaultRedirect);
          sessionStorage.setItem('xierf_login_origin', pathname);
        }
        router.push('/verify-otp');
        return;
      }

      if (res.csrfToken) setCsrfToken(res.csrfToken);
      const me = await refresh();
      router.replace(
        me ? resolveAuthorizedRedirect(me.roles, config.defaultRedirect) : config.defaultRedirect,
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.');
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
          <span className="mt-3 inline-block rounded bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-navy-900">
            {config.badge}
          </span>
          <h1 className="mt-2 text-xl font-bold text-navy-900">{config.portalTitle}</h1>
          <p className="mt-1 text-xs text-ink-muted">{config.portalSubtitle}</p>
        </div>

        <SessionEndedNotice />
        {error && (
          <div role="alert" aria-live="assertive" className="mt-5 rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="portal-identifier" className="block text-sm font-medium text-navy-900">
                Email Address or Username
              </label>
              {config.showUsernameRecovery && (
                <Link href="/recover-username" className="text-[11px] font-medium text-slate-brand hover:underline">
                  Forgot username?
                </Link>
              )}
            </div>
            <input
              id="portal-identifier"
              type="text"
              required
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="mt-1 w-full rounded border border-slate-400 px-3 py-2.5 text-sm"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="portal-password" className="block text-sm font-medium text-navy-900">
                Password
              </label>
              <Link href="/forgot-password" className="text-xs font-medium text-slate-brand hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative mt-1">
              <input
                id="portal-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded border border-slate-400 px-3 py-2.5 pr-11 text-sm"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-navy-900"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-ink-muted">
            <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
            Keep me signed in on this device
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
          >
            {submitting ? 'Verifying…' : 'Continue'}
          </button>
        </form>

        <div className="mt-5 flex items-center justify-center gap-1.5 rounded bg-slate-50 px-3 py-2 text-[11px] text-ink-muted">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
          <span>Centralized XIERF Identity · Email OTP MFA enforced</span>
        </div>

        {config.registerHref && config.registerLabel && (
          <p className="mt-4 text-center text-xs text-ink-muted">
            New here?{' '}
            <Link href={config.registerHref} className="font-semibold text-navy-900 underline">
              {config.registerLabel}
            </Link>
          </p>
        )}

        <div className="mt-5 border-t border-slate-200 pt-4 text-center text-[11px] text-ink-muted">
          <span className="font-semibold">Portals:</span>{' '}
          <Link href="/platform-admin/login" className="hover:underline">Platform Admin</Link> ·{' '}
          <Link href="/editorial/login" className="hover:underline">Chief Editor</Link> ·{' '}
          <Link href="/board/login" className="hover:underline">Editorial Board</Link> ·{' '}
          <Link href="/reviewer/login" className="hover:underline">Reviewer</Link> ·{' '}
          <Link href="/author/login" className="hover:underline">Author</Link>
        </div>
      </div>
    </div>
  );
}
