'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, MailCheck } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';
import { getHomeForRoles, getLoginForPath } from '@/lib/role-routing';

interface InvitePreview {
  email: string;
  fullName: string;
  roleName: string;
  designation?: string | null;
  journal: { id: string; name: string; acronym: string } | null;
  journals?: Array<{ id: string; name: string; acronym: string }>;
  message: string | null;
  expiresAt: string;
  existingAccount: boolean;
}

function AcceptInvitationInner() {
  const params = useSearchParams();
  const token = params.get('token') || '';
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [username, setUsername] = useState('');
  const [institution, setInstitution] = useState('');
  const [country, setCountry] = useState('');
  const [orcid, setOrcid] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ message: string; redirectHint: string; roleName: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) {
      setError('Missing invitation token.');
      setLoading(false);
      return;
    }
    void apiRequest<InvitePreview>(`/auth/invitations/preview?token=${encodeURIComponent(token)}`)
      .then((d) => setPreview(d))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Invitation is invalid or expired.'))
      .finally(() => setLoading(false));
  }, [token]);

  async function handleAccept(e: React.FormEvent) {
    e.preventDefault();
    if (!preview?.existingAccount && password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        token,
        username: username.trim() || undefined,
        institution: institution.trim() || undefined,
        country: country.trim() || undefined,
        orcid: orcid.trim() || undefined,
      };
      if (!preview?.existingAccount) {
        payload.password = password;
      }
      const res = await apiRequest<{ message: string; redirectHint: string; roleName: string }>(
        '/auth/invitations/accept',
        { method: 'POST', body: JSON.stringify(payload) },
      );
      setDone(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to accept invitation.');
    } finally {
      setSubmitting(false);
    }
  }

  const assignedJournals = preview?.journals && preview.journals.length > 0
    ? preview.journals
    : preview?.journal
      ? [preview.journal]
      : [];

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-4 py-12">
      <div className="w-full max-w-md rounded-lg border border-slate-700 bg-white p-8 shadow-2xl">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-md bg-navy-900 text-gold-500">
            {done ? <CheckCircle2 className="h-6 w-6" /> : <MailCheck className="h-6 w-6" />}
          </div>
          <h1 className="mt-4 text-xl font-bold text-navy-900">Accept Editorial Invitation</h1>
        </div>

        {loading && <p className="mt-6 text-center text-sm text-ink-muted">Validating invitation…</p>}
        {error && <div role="alert" className="mt-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}

        {done ? (
          <div className="mt-6 space-y-4 text-center">
            <p className="rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{done.message}</p>
            <Link href={getLoginForPath(getHomeForRoles([done.roleName]))} className="block w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800">
              Proceed to Sign In
            </Link>
          </div>
        ) : preview ? (
          <form onSubmit={handleAccept} className="mt-5 space-y-4">
            <div className="rounded border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-800 space-y-1">
              <p><strong>Invitee:</strong> {preview.fullName} ({preview.email})</p>
              <p><strong>Role:</strong> {preview.designation || preview.roleName.replace(/_/g, ' ')}</p>
              {assignedJournals.length > 0 && (
                <div>
                  <strong>Assigned Journal{assignedJournals.length > 1 ? 's' : ''}:</strong>
                  <ul className="mt-1 list-disc pl-5 text-[11px] text-slate-700">
                    {assignedJournals.map((j) => (
                      <li key={j.id}>{j.name} ({j.acronym})</li>
                    ))}
                  </ul>
                </div>
              )}
              {preview.message && <p className="mt-2 border-t border-slate-200 pt-2 italic text-slate-600">&ldquo;{preview.message}&rdquo;</p>}
            </div>

            {preview.existingAccount ? (
              <p className="rounded border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
                An account with this email already exists. Accepting will activate your new role and journal assignment(s) without changing your existing password.
              </p>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-semibold text-navy-900">Username (optional)</label>
                  <input value={username} onChange={(e) => setUsername(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" placeholder="dr.smith" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-navy-900">Create Password *</label>
                  <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" minLength={10} />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-navy-900">Confirm Password *</label>
                  <input required type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" minLength={10} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-navy-900">Institution</label>
                    <input value={institution} onChange={(e) => setInstitution(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-navy-900">Country</label>
                    <input value={country} onChange={(e) => setCountry(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-navy-900">ORCID iD</label>
                  <input value={orcid} onChange={(e) => setOrcid(e.target.value)} placeholder="0000-0000-0000-0000" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
                </div>
              </>
            )}

            <button disabled={submitting} type="submit" className="w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60">
              {submitting ? 'Activating…' : 'Accept Invitation & Activate'}
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}

export default function AcceptInvitationPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-navy-950 text-sm text-white">Loading…</div>}>
      <AcceptInvitationInner />
    </Suspense>
  );
}
