import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import type { PublicJournalDetail } from '@ijfma/shared-types';
import { listJournalPages } from '@/lib/api';
import { Breadcrumbs } from './Breadcrumbs';
import { JournalSubNavMenu, type JournalNavLink } from './JournalSubNavMenu';

// All slugs already represented by dedicated built-in tabs so they never duplicate inside dropdowns or main nav
const BUILT_IN_SLUGS = new Set([
  'about-the-journal',
  'about',
  'aim-and-scope',
  'aims-and-scope',
  'journal-information',
  'editorial-board',
  'current-issue',
  'archives',
  'articles',
  'author-guidelines',
  'apc',
  'contact',
  'submission',
]);

function dedupeLinks(items: JournalNavLink[]): JournalNavLink[] {
  const seenHrefs = new Set<string>();
  const out: JournalNavLink[] = [];
  for (const item of items) {
    const key = item.href.toLowerCase();
    if (seenHrefs.has(key)) continue;
    seenHrefs.add(key);
    out.push({
      ...item,
      children: item.children ? dedupeLinks(item.children) : undefined,
    });
  }
  return out;
}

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

  // Deduplicate incoming pages by normalized baseSlug first (keeps first resolved record)
  const seenPageSlugs = new Set<string>();
  const visiblePages = dynamicPages.filter((p) => {
    const norm = p.baseSlug.toLowerCase().trim();
    if (seenPageSlugs.has(norm)) return false;
    seenPageSlugs.add(norm);
    return p.isVisibleInNav && p.navigationGroup !== 'hidden' && p.navigationGroup !== 'footer';
  });

  const pageHref = (p: (typeof visiblePages)[number]) =>
    p.isCustom || p.navigationGroup === 'main' || p.navigationGroup.startsWith('dropdown:')
      ? `${base}/${p.baseSlug}`
      : `${base}/policies/${p.baseSlug}`;

  // Group pages assigned to `dropdown:<parentKey>`
  const dropdownChildrenMap = new Map<string, JournalNavLink[]>();
  for (const p of visiblePages) {
    if (p.navigationGroup.startsWith('dropdown:')) {
      const parentKey = p.navigationGroup.slice('dropdown:'.length);
      const list = dropdownChildrenMap.get(parentKey) ?? [];
      list.push({ key: `child-${p.baseSlug}`, label: p.title, href: pageHref(p) });
      dropdownChildrenMap.set(parentKey, list);
    }
  }

  // Built-in core tabs (with any dashboard-assigned dropdown children attached)
  const coreItems: JournalNavLink[] = [
    { key: 'home', label: 'Journal Home', href: base },
    { key: 'about', label: 'About', href: `${base}/about`, children: dropdownChildrenMap.get('about') },
    { key: 'aim-and-scope', label: 'Aims & Scope', href: `${base}/aim-and-scope`, children: dropdownChildrenMap.get('aim-and-scope') },
    { key: 'editorial-board', label: 'Editorial Board', href: `${base}/editorial-board`, children: dropdownChildrenMap.get('editorial-board') },
    { key: 'current-issue', label: 'Current Issue', href: `${base}/current-issue` },
    { key: 'archives', label: 'Archives', href: `${base}/archives` },
    { key: 'articles', label: 'Articles', href: `${base}/articles` },
    { key: 'author-guidelines', label: 'Author Guidelines', href: `${base}/author-guidelines`, children: dropdownChildrenMap.get('author-guidelines') },
    { key: 'apc', label: 'APC', href: `${base}/apc`, children: dropdownChildrenMap.get('apc') },
    { key: 'contact', label: 'Contact', href: `${base}/contact`, children: dropdownChildrenMap.get('contact') },
  ];

  // Top-level custom pages explicitly placed on Main Navbar
  const mainNavCustomTabs: JournalNavLink[] = visiblePages
    .filter((p) => p.navigationGroup === 'main' && !BUILT_IN_SLUGS.has(p.baseSlug.toLowerCase()))
    .map((p) => ({
      key: `main-${p.baseSlug}`,
      label: p.title,
      href: pageHref(p),
      children: dropdownChildrenMap.get(p.baseSlug),
    }));

  const combinedCoreItems = dedupeLinks([...coreItems, ...mainNavCustomTabs]);

  // Dynamic Policies Dropdown (excludes built-in core slugs so About/Editorial Board/Author Guidelines never duplicate!)
  const policyItems = dedupeLinks(
    visiblePages
      .filter(
        (p) =>
          !BUILT_IN_SLUGS.has(p.baseSlug.toLowerCase()) &&
          (p.navigationGroup === 'policies' ||
            (!p.navigationGroup && (p.category === 'POLICY' || p.category === 'ETHICS'))),
      )
      .map((p) => ({
        key: `policy-${p.baseSlug}`,
        label: p.title,
        href: `${base}/policies/${p.baseSlug}`,
      })),
  );

  // Dynamic More Dropdown
  const moreItems = dedupeLinks(
    visiblePages
      .filter((p) => p.navigationGroup === 'more' && !BUILT_IN_SLUGS.has(p.baseSlug.toLowerCase()))
      .map((p) => ({
        key: `more-${p.baseSlug}`,
        label: p.title,
        href: pageHref(p),
      })),
  );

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
          coreItems={combinedCoreItems}
          policyItems={policyItems}
          customItems={moreItems}
          policiesIndexHref={`${base}/policies`}
        />
      </div>
    </div>
  );
}
