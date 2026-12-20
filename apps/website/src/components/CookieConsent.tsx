'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Cookie, X } from 'lucide-react';

interface CookiePreferences {
  essential: true;
  preferences: boolean;
  analytics: boolean;
  updatedAt: string;
}

const COOKIE_NAME = 'ijfma_cookie_consent';
const STORAGE_KEY = 'ijfma_cookie_consent_v1';
const SIX_MONTHS_SECONDS = 60 * 60 * 24 * 180;

function readSavedPreferences(): CookiePreferences | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CookiePreferences>;
      if (typeof parsed.preferences === 'boolean' && typeof parsed.analytics === 'boolean') {
        return {
          essential: true,
          preferences: parsed.preferences,
          analytics: parsed.analytics,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        };
      }
    }
  } catch {
    // Ignore storage read errors
  }

  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${COOKIE_NAME}=`));
  if (match) {
    try {
      const decoded = decodeURIComponent(match.split('=').slice(1).join('='));
      const parsed = JSON.parse(decoded) as Partial<CookiePreferences>;
      if (typeof parsed.preferences === 'boolean' && typeof parsed.analytics === 'boolean') {
        return {
          essential: true,
          preferences: parsed.preferences,
          analytics: parsed.analytics,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
        };
      }
    } catch {
      // Ignore malformed cookie
    }
  }
  return null;
}

function persistPreferences(prefs: CookiePreferences) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota/privacy errors
  }

  const encoded = encodeURIComponent(JSON.stringify(prefs));
  const secureFlag = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${COOKIE_NAME}=${encoded}; Path=/; Max-Age=${SIX_MONTHS_SECONDS}; SameSite=Lax${secureFlag}`;
  window.dispatchEvent(new CustomEvent('ijfma:cookie-consent-updated', { detail: prefs }));
}

export function CookieConsent() {
  const [visible, setVisible] = useState(false);
  const [showPreferences, setShowPreferences] = useState(false);
  const [preferences, setPreferences] = useState(false);
  const [analytics, setAnalytics] = useState(false);

  useEffect(() => {
    const saved = readSavedPreferences();
    if (saved) {
      setPreferences(saved.preferences);
      setAnalytics(saved.analytics);
      setVisible(false);
    } else {
      setVisible(true);
    }

    const handleOpen = () => {
      const current = readSavedPreferences();
      if (current) {
        setPreferences(current.preferences);
        setAnalytics(current.analytics);
      }
      setShowPreferences(true);
      setVisible(true);
    };

    window.addEventListener('ijfma:open-cookie-settings', handleOpen);
    return () => window.removeEventListener('ijfma:open-cookie-settings', handleOpen);
  }, []);

  if (!visible) return null;

  const save = (nextPreferences: boolean, nextAnalytics: boolean) => {
    const payload: CookiePreferences = {
      essential: true,
      preferences: nextPreferences,
      analytics: nextAnalytics,
      updatedAt: new Date().toISOString(),
    };
    persistPreferences(payload);
    setPreferences(nextPreferences);
    setAnalytics(nextAnalytics);
    setShowPreferences(false);
    setVisible(false);
  };

  return (
    <div
      role="region"
      aria-label="Cookie preferences"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border-hairline bg-white shadow-[0_-8px_24px_rgba(16,36,58,0.12)]"
    >
      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <Cookie className="mt-0.5 h-5 w-5 shrink-0 text-gold-600" aria-hidden="true" />
            <div className="min-w-0 space-y-1">
              <h2 className="font-sans text-sm font-semibold text-navy-950">
                Cookie Notice
              </h2>
              <p className="max-w-3xl font-body text-sm leading-relaxed text-ink-muted">
                This website uses strictly necessary cookies to ensure core functionality and, with your consent, optional preference and privacy-conscious analytics cookies. Read our{' '}
                <Link
                  href="/policies/privacy-policy"
                  className="font-medium text-accent-blue hover:underline"
                >
                  Privacy Policy
                </Link>{' '}
                for details.
              </p>
            </div>
          </div>

          <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center lg:pt-1">
            <button
              type="button"
              onClick={() => setShowPreferences((v) => !v)}
              aria-expanded={showPreferences}
              className="rounded border border-border-hairline bg-white px-3.5 py-2 font-sans text-xs font-medium text-navy-900 transition-colors hover:bg-surface"
            >
              {showPreferences ? 'Hide Preferences' : 'Manage Preferences'}
            </button>
            <button
              type="button"
              onClick={() => save(false, false)}
              className="rounded border border-border-hairline bg-surface px-3.5 py-2 font-sans text-xs font-medium text-navy-900 transition-colors hover:bg-white"
            >
              Reject Non-Essential
            </button>
            <button
              type="button"
              onClick={() => save(true, true)}
              className="rounded bg-navy-900 px-4 py-2 font-sans text-xs font-medium text-white transition-colors hover:bg-navy-800"
            >
              Accept All
            </button>
            {readSavedPreferences() && (
              <button
                type="button"
                onClick={() => setVisible(false)}
                aria-label="Close cookie preferences"
                className="inline-flex h-8 w-8 items-center justify-center rounded text-ink-muted hover:bg-surface hover:text-navy-900"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {showPreferences && (
          <div className="mt-4 rounded border border-border-hairline bg-surface p-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded border border-border-hairline bg-white p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-sans text-xs font-semibold text-navy-950">
                    Essential Cookies
                  </span>
                  <span className="rounded bg-surface px-2 py-0.5 font-sans text-[10px] font-semibold uppercase tracking-[0.04em] text-navy-800">
                    Always On
                  </span>
                </div>
                <p className="mt-1.5 font-body text-xs leading-relaxed text-ink-muted">
                  Required for basic site operation, security, and remembering your cookie consent choice.
                </p>
              </div>

              <label className="flex cursor-pointer flex-col justify-between rounded border border-border-hairline bg-white p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-sans text-xs font-semibold text-navy-950">
                    Preference Cookies
                  </span>
                  <input
                    type="checkbox"
                    checked={preferences}
                    onChange={(e) => setPreferences(e.target.checked)}
                    className="h-4 w-4 rounded border-border-hairline text-navy-900 focus:ring-accent-blue"
                  />
                </div>
                <p className="mt-1.5 font-body text-xs leading-relaxed text-ink-muted">
                  Remembers optional interface and search display preferences across visits.
                </p>
              </label>

              <label className="flex cursor-pointer flex-col justify-between rounded border border-border-hairline bg-white p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-sans text-xs font-semibold text-navy-950">
                    Analytics Cookies
                  </span>
                  <input
                    type="checkbox"
                    checked={analytics}
                    onChange={(e) => setAnalytics(e.target.checked)}
                    className="h-4 w-4 rounded border-border-hairline text-navy-900 focus:ring-accent-blue"
                  />
                </div>
                <p className="mt-1.5 font-body text-xs leading-relaxed text-ink-muted">
                  Helps the journal understand aggregate readership usage without identifying individuals.
                </p>
              </label>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => save(preferences, analytics)}
                className="rounded bg-navy-900 px-4 py-2 font-sans text-xs font-medium text-white transition-colors hover:bg-navy-800"
              >
                Save Preferences
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
