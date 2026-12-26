'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { UserPlus } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api';

export function PortalRegisterForm({
  role,
  title,
  subtitle,
  loginHref,
}: {
  role: 'AUTHOR' | 'REVIEWER';
  title: string;
  subtitle: string;
  loginHref: string;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [institution, setInstitution] = useState('');
  const [department, setDepartment] = useState('');
  const [country, setCountry] = useState('');
  const [interests, setInterests] = useState('');
  const [orcid, setOrcid] = useState('');
  const [terms, setTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    if (!terms) {
      setError('Please accept the terms and privacy notice.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          role,
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          username: username.trim() || undefined,
          password,
          institution: institution.trim() || undefined,
          department: department.trim() || undefined,
          country: country.trim() || undefined,
          researchInterests: interests
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          orcid: orcid.trim() || undefined,
          termsAccepted: true,
        }),
      });
      router.push(`/verify-email?email=${encodeURIComponent(email.trim().toLowerCase())}&from=login`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-navy-950 px-4 py-10">
      <div className="w-full max-w-xl rounded-lg border border-slate-700 bg-white p-8 shadow-2xl">
        <div className="text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-md bg-navy-900 text-gold-500">
            <UserPlus className="h-5 w-5" />
          </div>
          <h1 className="mt-3 text-xl font-bold text-navy-900">{title}</h1>
          <p className="mt-1 text-xs text-ink-muted">{subtitle}</p>
        </div>

        {error && (
          <div role="alert" className="mt-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-navy-900">Full Name *</label>
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-navy-900">Professional Email *</label>
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-navy-900">Username (optional)</label>
            <input value={username} onChange={(e) => setUsername(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-navy-900">Country</label>
            <input value={country} onChange={(e) => setCountry(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-navy-900">Institution / Affiliation</label>
            <input value={institution} onChange={(e) => setInstitution(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-navy-900">Department</label>
            <input value={department} onChange={(e) => setDepartment(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-navy-900">
              Areas of Expertise / Research Interests (comma-separated)
            </label>
            <input
              value={interests}
              onChange={(e) => setInterests(e.target.value)}
              placeholder="Machine Learning, NLP, Autonomous Agents"
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-navy-900">ORCID (optional)</label>
            <input value={orcid} onChange={(e) => setOrcid(e.target.value)} placeholder="0000-0000-0000-0000" className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-navy-900">Password (min 12 chars) *</label>
            <input required minLength={12} type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-navy-900">Confirm Password *</label>
            <input required minLength={12} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <label className="sm:col-span-2 flex items-start gap-2 text-xs text-ink-muted">
            <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-0.5" />
            <span>
              I accept the platform Terms of Service, Privacy Policy, and peer-review confidentiality obligations.
            </span>
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded bg-navy-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-navy-800 disabled:opacity-60"
            >
              {submitting ? 'Creating account…' : `Create ${role === 'REVIEWER' ? 'Reviewer' : 'Author'} Account`}
            </button>
          </div>
        </form>

        <p className="mt-5 text-center text-xs text-ink-muted">
          Already registered?{' '}
          <Link href={loginHref} className="font-semibold text-navy-900 underline">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
