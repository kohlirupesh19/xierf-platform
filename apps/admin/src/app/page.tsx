'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  BookCopy,
  BookOpen,
  CalendarClock,
  ExternalLink,
  FileText,
  Library,
  Plus,
  Sparkles,
} from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { useJournal } from '@/components/JournalContext';
import { apiRequest, ApiError, WEBSITE_URL } from '@/lib/api';

interface PublisherOverview {
  totalJournals: number;
  activeJournals: number;
  draftJournals: number;
  archivedJournals: number;
  totalVolumes: number;
  publishedIssues: number;
  publishedArticles: number;
  draftArticles: number;
  activeCalls: number;
  publishedSpecialIssues: number;
  recentAudit: Array<{
    id: string;
    action: string;
    resourceType: string;
    actorEmail: string | null;
    createdAt: string;
  }>;
}

export default function AdminOverviewPage() {
  const { selectedJournal, selectedJournalId } = useJournal();
  const [data, setData] = useState<PublisherOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const qs = selectedJournalId ? `?journalId=${encodeURIComponent(selectedJournalId)}` : '';
    apiRequest<PublisherOverview>(`/admin/publisher/overview${qs}`)
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load overview'));
  }, [selectedJournalId]);

  const cards = [
    { label: 'Total Journals', value: data?.totalJournals ?? 0, sub: `${data?.activeJournals ?? 0} active · ${data?.draftJournals ?? 0} draft`, icon: Library, href: '/journals' },
    { label: 'Volumes', value: data?.totalVolumes ?? 0, sub: 'Across all journals', icon: BookCopy, href: '/volumes' },
    { label: 'Published Issues', value: data?.publishedIssues ?? 0, sub: 'Publicly live', icon: BookOpen, href: '/issues' },
    { label: 'Published Articles', value: data?.publishedArticles ?? 0, sub: `${data?.draftArticles ?? 0} in draft`, icon: FileText, href: '/articles' },
    { label: 'Active Calls', value: data?.activeCalls ?? 0, sub: 'Calls for papers', icon: CalendarClock, href: '/calls-for-papers' },
    { label: 'Special Issues', value: data?.publishedSpecialIssues ?? 0, sub: 'Published collections', icon: Sparkles, href: '/special-issues' },
  ];

  return (
    <DashboardShell
      title={selectedJournal ? `${selectedJournal.acronym} Overview` : 'Publisher Overview'}
      breadcrumb={selectedJournal ? selectedJournal.name : 'XIERF Console — All Journals'}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={WEBSITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-navy-900"
          >
            View XIERF Website <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <Link
            href="/journals/new"
            className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <Plus className="h-3.5 w-3.5" /> Add New Journal
          </Link>
        </div>
      }
    >
      {error && (
        <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <Link
              key={c.label}
              href={c.href}
              className="rounded border border-border-hairline bg-white p-5 transition-colors hover:border-navy-800"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  {c.label}
                </span>
                <Icon className="h-4 w-4 text-navy-800" />
              </div>
              <div className="mt-2 font-serif text-3xl font-semibold text-navy-950">
                {c.value}
              </div>
              <div className="mt-1 text-xs text-ink-muted">{c.sub}</div>
            </Link>
          );
        })}
      </div>

      {/* Quick Actions */}
      <section className="mt-6 rounded border border-border-hairline bg-white p-5">
        <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">
          Quick Actions
        </h2>
        <div className="mt-4 flex flex-wrap gap-2.5 text-xs font-semibold">
          <Link href="/journals" className="rounded bg-navy-900 px-3.5 py-2 text-white hover:bg-navy-800">
            Manage 12+ Journals
          </Link>
          <Link href="/journals/new" className="rounded border border-slate-300 px-3.5 py-2 text-navy-900 hover:bg-slate-50">
            Add New Journal
          </Link>
          <Link href="/volumes" className="rounded border border-slate-300 px-3.5 py-2 text-navy-900 hover:bg-slate-50">
            Create Volume
          </Link>
          <Link href="/issues" className="rounded border border-slate-300 px-3.5 py-2 text-navy-900 hover:bg-slate-50">
            Create Issue
          </Link>
          <Link href="/articles/new" className="rounded border border-slate-300 px-3.5 py-2 text-navy-900 hover:bg-slate-50">
            Add Article
          </Link>
          <Link href="/calls-for-papers" className="rounded border border-slate-300 px-3.5 py-2 text-navy-900 hover:bg-slate-50">
            New Call for Papers
          </Link>
          <Link href="/special-issues" className="rounded border border-slate-300 px-3.5 py-2 text-navy-900 hover:bg-slate-50">
            New Special Issue
          </Link>
        </div>
      </section>

      {/* Recent Activity */}
      <section className="mt-6 rounded border border-border-hairline bg-white p-5">
        <h2 className="border-b border-border-hairline pb-2 text-sm font-bold text-navy-900">
          Recent Administrative Activity
        </h2>
        {!data?.recentAudit?.length ? (
          <p className="mt-3 text-sm text-ink-muted">No recent audit events recorded.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border-hairline text-xs">
            {data.recentAudit.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>
                  <strong className="font-mono text-navy-900">{row.action}</strong>{' '}
                  <span className="text-ink-muted">({row.resourceType})</span>
                </span>
                <span className="text-ink-muted">
                  {row.actorEmail || 'system'} &middot; {new Date(row.createdAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </DashboardShell>
  );
}
