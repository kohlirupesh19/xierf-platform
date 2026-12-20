'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Plus, Search } from 'lucide-react';
import { PERMISSIONS } from '@ijfma/shared-types';
import { DashboardShell } from '@/components/DashboardShell';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/components/AuthContext';
import { useJournal } from '@/components/JournalContext';
import { apiRequest, ApiError, WEBSITE_URL } from '@/lib/api';

interface AdminJournalRow {
  id: string;
  name: string;
  acronym: string;
  standardAbbreviation: string;
  slug: string;
  status: string;
  isPublic: boolean;
  issnOnline: string | null;
  volumeCount: number;
  issueCount: number;
  articleCount: number;
}

export default function JournalsAdminPage() {
  const { hasPermission } = useAuth();
  const { setSelectedJournalSlug, refreshJournals } = useJournal();
  const canPublish = hasPermission(PERMISSIONS.JOURNALS_PUBLISH);
  const [rows, setRows] = useState<AdminJournalRow[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (q.trim()) qs.set('q', q.trim());
      if (status) qs.set('status', status);
      const res = await apiRequest<{ data: AdminJournalRow[] }>(
        `/admin/journals${qs.toString() ? `?${qs.toString()}` : ''}`,
      );
      setRows(res.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load journals');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [status]);

  async function togglePublish(j: AdminJournalRow) {
    setError(null);
    setMessage(null);
    try {
      const endpoint = j.isPublic ? `/admin/journals/${j.id}/unpublish` : `/admin/journals/${j.id}/publish`;
      await apiRequest(endpoint, { method: 'POST' });
      setMessage(j.isPublic ? `${j.acronym} set to Draft (unpublished).` : `${j.acronym} is now ACTIVE and published publicly.`);
      await Promise.all([load(), refreshJournals()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action failed');
    }
  }

  return (
    <DashboardShell
      title="Journal Management"
      breadcrumb="Multi-Journal Portfolio"
      actions={
        <Link
          href="/journals/new"
          className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
        >
          <Plus className="h-3.5 w-3.5" /> Add New Journal
        </Link>
      }
    >
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {message && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{message}</div>}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void load()}
            placeholder="Search journal name, acronym, abbreviation, or slug…"
            className="w-full rounded border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="DRAFT">Draft</option>
          <option value="ACTIVE">Active (Published)</option>
          <option value="ARCHIVED">Archived</option>
        </select>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-navy-900 hover:bg-slate-50"
        >
          Search
        </button>
      </div>

      <div className="overflow-x-auto rounded border border-border-hairline bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border-hairline bg-surface text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <tr>
              <th className="px-4 py-3">Acronym</th>
              <th className="px-4 py-3">Journal Title &amp; ISO 4 Abbreviation</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Content</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-ink-muted">Loading journals…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-ink-muted">No journals found.</td></tr>
            ) : (
              rows.map((j) => (
                <tr key={j.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-mono text-xs font-bold text-navy-900">{j.acronym}</td>
                  <td className="px-4 py-3">
                    <Link href={`/journals/${j.id}`} className="font-semibold text-navy-950 hover:text-accent-blue">
                      {j.name}
                    </Link>
                    <div className="text-xs text-ink-muted">
                      {j.standardAbbreviation} &middot; <span className="font-mono">/journals/{j.slug}</span>
                      {j.issnOnline ? ` · e-ISSN ${j.issnOnline}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={j.status} /></td>
                  <td className="px-4 py-3 text-xs text-ink-muted">
                    {j.volumeCount} vol &middot; {j.issueCount} iss &middot; {j.articleCount} art
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <Link
                        href={`/journals/${j.id}`}
                        onClick={() => setSelectedJournalSlug(j.slug)}
                        className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-navy-900 hover:bg-slate-50"
                      >
                        Manage
                      </Link>
                      {canPublish && j.status !== 'ARCHIVED' && (
                        <button
                          type="button"
                          onClick={() => void togglePublish(j)}
                          className={`rounded px-2.5 py-1 text-xs font-semibold ${
                            j.isPublic
                              ? 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                              : 'bg-navy-900 text-white hover:bg-navy-800'
                          }`}
                        >
                          {j.isPublic ? 'Set Draft' : 'Set Active'}
                        </button>
                      )}
                      {j.isPublic && (
                        <a
                          href={`${WEBSITE_URL}/journals/${j.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs text-accent-blue hover:bg-slate-50"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </DashboardShell>
  );
}
