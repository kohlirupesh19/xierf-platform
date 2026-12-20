import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import type { PublicJournalDetail } from '@ijfma/shared-types';
import { Breadcrumbs } from './Breadcrumbs';

export function JournalSubNav({
  journal,
  active,
}: {
  journal: PublicJournalDetail;
  active:
    | 'home'
    | 'about'
    | 'aim-and-scope'
    | 'editorial-board'
    | 'current-issue'
    | 'archives'
    | 'articles'
    | 'author-guidelines'
    | 'ethics'
    | 'apc'
    | 'submission'
    | 'contact';
}) {
  const base = `/journals/${journal.slug}`;
  const navItems: Array<{ key: typeof active; label: string; href: string }> = [
    { key: 'home', label: 'Journal Home', href: base },
    { key: 'about', label: 'About', href: `${base}/about` },
    { key: 'aim-and-scope', label: 'Aims & Scope', href: `${base}/aim-and-scope` },
    { key: 'editorial-board', label: 'Editorial Board', href: `${base}/editorial-board` },
    { key: 'current-issue', label: 'Current Issue', href: `${base}/current-issue` },
    { key: 'archives', label: 'Archives', href: `${base}/archives` },
    { key: 'articles', label: 'Articles', href: `${base}/articles` },
    { key: 'author-guidelines', label: 'Author Guidelines', href: `${base}/author-guidelines` },
    { key: 'ethics', label: 'Publication Ethics', href: `${base}/policies/publication-ethics` },
    { key: 'apc', label: 'APC', href: `${base}/apc` },
    { key: 'contact', label: 'Contact', href: `${base}/contact` },
  ];

  return (
    <div className="border-b border-border-hairline bg-surface">
      <div className="mx-auto max-w-7xl px-4 pt-3 sm:px-6 lg:px-8">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Journals', href: '/journals' },
            { label: journal.acronym, href: base },
          ]}
        />

        <div className="mt-3 flex flex-col gap-4 pb-4 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 font-sans text-[11px] font-semibold uppercase tracking-[0.06em]">
              <span className="rounded border border-gold-500/70 bg-white px-2 py-0.5 text-navy-900">
                {journal.acronym}
              </span>
              <span className="text-ink-muted">{journal.standardAbbreviation}</span>
              {journal.issnOnline && <span className="text-ink-muted">&middot; e-ISSN {journal.issnOnline}</span>}
              {journal.issnPrint && <span className="text-ink-muted">&middot; ISSN {journal.issnPrint}</span>}
            </div>
            <h1 className="font-serif text-2xl font-semibold leading-snug text-navy-950 sm:text-3xl">
              {journal.name}
            </h1>
          </div>

          {journal.submissionsEnabled && journal.googleFormUrl ? (
            <a
              href={
                journal.googleFormUrl.includes('@') && !journal.googleFormUrl.includes('://')
                  ? `mailto:${journal.googleFormUrl}?subject=${encodeURIComponent(`Manuscript Submission — ${journal.acronym}`)}`
                  : journal.googleFormUrl
              }
              {...(journal.googleFormUrl.includes('://') && !journal.googleFormUrl.startsWith('mailto:')
                ? { target: '_blank', rel: 'noopener noreferrer' }
                : {})}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#D8FD34] px-4 py-2 font-sans text-xs font-bold text-[#050505] ring-1 ring-[#050505] transition hover:-translate-y-0.5"
            >
              <span>Submit Manuscript</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : (
            <Link
              href={`${base}/submission`}
              className="inline-flex shrink-0 items-center rounded border border-border-hairline bg-white px-4 py-2 font-sans text-xs font-medium text-navy-900 transition-colors hover:bg-white/70"
            >
              Submission Info
            </Link>
          )}
        </div>

        <nav aria-label={`${journal.acronym} navigation`} className="-mb-px flex gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const isActive = item.key === active;
            return (
              <Link
                key={item.key}
                href={item.href}
                className={`whitespace-nowrap border-b-2 px-3 py-2.5 font-sans text-xs font-semibold uppercase tracking-[0.04em] transition-colors ${
                  isActive
                    ? 'border-navy-900 text-navy-950'
                    : 'border-transparent text-ink-muted hover:border-border-hairline hover:text-navy-900'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
