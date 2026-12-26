'use client';

import { useState } from 'react';
import Link from 'next/link';
import { apiRequest, ApiError } from '@/lib/api';
import { OtpInput } from '@/components/OtpInput';

export default function RecoverUsernamePage() {
  const [step, setStep] = useState<'request' | 'verify' | 'done'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function requestCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{ message: string }>('/auth/username/recover', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      setMessage(res.message);
      setStep('verify');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to send code.');
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(override?: string) {
    const clean = (override ?? code).trim();
    if (clean.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ message: string }>('/auth/username/verify', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase(), code: clean }),
      });
      setMessage(res.message);
      setStep('done');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-slate-700 bg-white p-8 shadow-2xl">
        <h1 className="text-xl font-bold text-navy-900">Recover Username</h1>
        <p className="mt-1.5 text-xs text-ink-muted">
          Verify ownership of your registered email address. For security, usernames are sent only to your verified inbox.
        </p>

        {error && <div role="alert" className="mt-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
        {message && <div role="status" className="mt-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{message}</div>}

        {step === 'request' && (
          <form onSubmit={requestCode} className="mt-5 space-y-4">
            <div>
              <label htmlFor="recover-email" className="block text-sm font-medium text-navy-900">Registered Email</label>
              <input id="recover-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded border border-slate-400 px-3 py-2.5 text-sm" />
            </div>
            <button type="submit" disabled={busy} className="w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white">
              {busy ? 'Sending…' : 'Send Verification Code'}
            </button>
          </form>
        )}

        {step === 'verify' && (
          <div className="mt-5 space-y-4">
            <OtpInput value={code} onChange={setCode} onComplete={(c) => void verifyCode(c)} disabled={busy} />
            <button type="button" disabled={busy || code.length !== 6} onClick={() => void verifyCode()} className="w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              {busy ? 'Verifying…' : 'Verify & Send Username'}
            </button>
          </div>
        )}

        <div className="mt-5 text-center text-xs">
          <Link href="/login" className="font-medium text-slate-brand hover:underline">&larr; Back to sign in</Link>
        </div>
      </div>
    </div>
  );
}
