import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import type { PublicJournalDetail } from '@ijfma/shared-types';
import { listJournalPages } from '@/lib/api';
import { Breadcrumbs } from './Breadcrumbs';
import { JournalSubNavMenu, type JournalNavLink } from './JournalSubNavMenu';

const BUILT_IN_SLUGS = new Set([
  'about-the-journal',
  'journal-information',
  'editorial-board',
  'author-guidelines',
]);

export async function JournalSubNav({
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
    | 'policies'
    | 'apc'
    | 'submission'
    | 'contact'
    | 'custom';
}) {
  const base = `/journals/${journal.slug}`;
  const dynamicPages = await listJournalPages(journal.slug);

  const coreItems: JournalNavLink[] = [
    { key: 'home', label: 'Journal Home', href: base },
    { key: 'about', label: 'About', href: `${base}/about` },
    { key: 'aim-and-scope', label: 'Aims & Scope', href: `${base}/aim-and-scope` },
    { key: 'editorial-board', label: 'Editorial Board', href: `${base}/editorial-board` },
    { key: 'current-issue', label: 'Current Issue', href: `${base}/current-issue` },
    { key: 'archives', label: 'Archives', href: `${base}/archives` },
    { key: 'articles', label: 'Articles', href: `${base}/articles` },
    { key: 'author-guidelines', label: 'Author Guidelines', href: `${base}/author-guidelines` },
    { key: 'apc', label: 'APC', href: `${base}/apc` },
    { key: 'contact', label: 'Contact', href: `${base}/contact` },
  ];

  // Dynamically populate Policies dropdown with ALL published policy/ethics/author pages configured for this journal
  const policyItems: JournalNavLink[] = dynamicPages
    .filter(
      (p) =>
        p.isVisibleInNav &&
        !p.isCustom &&
        (p.navigationGroup === 'policies' ||
          p.category === 'POLICY' ||
          p.category === 'ETHICS' ||
          (p.category === 'AUTHOR' && !BUILT_IN_SLUGS.has(p.baseSlug))),
    )
    .map((p) => ({
      key: `policy-${p.baseSlug}`,
      label: p.title,
      href: `${base}/policies/${p.baseSlug}`,
    }));

  // Dynamically populate More dropdown with ALL published custom pages or extra main-nav pages
  const customItems: JournalNavLink[] = dynamicPages
    .filter(
      (p) =>
        p.isVisibleInNav &&
        (p.isCustom || (p.navigationGroup === 'main' && !BUILT_IN_SLUGS.has(p.baseSlug))),
    )
    .map((p) => ({
      key: `custom-${p.baseSlug}`,
      label: p.title,
      href: p.isCustom ? `${base}/${p.baseSlug}` : `${base}/policies/${p.baseSlug}`,
    }));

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
              className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full bg-[#D8FD34] px-4 py-2 font-sans text-xs font-bold text-[#050505] ring-1 ring-[#050505] transition hover:-translate-y-0.5"
            >
              <span>Submit Manuscript</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : (
            <Link
              href={`${base}/submission`}
              className="inline-flex w-fit shrink-0 items-center rounded border border-border-hairline bg-white px-4 py-2 font-sans text-xs font-medium text-navy-900 transition-colors hover:bg-white/70"
            >
              Submission Info
            </Link>
          )}
        </div>

        <JournalSubNavMenu
          journalAcronym={journal.acronym}
          activeKey={active}
          coreItems={coreItems}
          policyItems={policyItems}
          customItems={customItems}
          policiesIndexHref={`${base}/policies`}
        />
      </div>
    </div>
  );
}
