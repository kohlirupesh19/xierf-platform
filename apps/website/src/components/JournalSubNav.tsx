import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import type { PublicJournalDetail } from '@ijfma/shared-types';
import { getJournalNavigation, listJournalPages, type PublicJournalNavItem } from '@/lib/api';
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
  const [navRes, dynamicPages] = await Promise.all([
    getJournalNavigation(journal.slug),
    listJournalPages(journal.slug),
  ]);

  // Helper to resolve href for a dynamic page
  const pageBySlug = new Map(dynamicPages.map((p) => [p.baseSlug, p]));
  const resolvePageHref = (slug: string) => {
    const meta = pageBySlug.get(slug);
    if (!meta) return `${base}/${slug}`;
    return meta.isCustom || meta.navigationGroup === 'main' || meta.navigationGroup.startsWith('dropdown:')
      ? `${base}/${slug}`
      : `${base}/policies/${slug}`;
  };

  let combinedCoreItems: JournalNavLink[] = [];
  let policyItems: JournalNavLink[] = [];
  let moreItems: JournalNavLink[] = [];

  if (navRes.items.length > 0) {
    // 100% Database-driven Website Builder navigation tree (multi-level, zero hardcoded core tabs!)
    const byParent = new Map<string | null, PublicJournalNavItem[]>();
    for (const item of navRes.items) {
      if (!item.isVisible) continue;
      const key = item.parentId || null;
      const list = byParent.get(key) ?? [];
      list.push(item);
      byParent.set(key, list);
    }

    const isPolicyPage = (p: (typeof dynamicPages)[number]) => {
      const cat = (p.category || '').toUpperCase();
      const slug = (p.baseSlug || '').toLowerCase();
      return (
        cat === 'POLICY' ||
        cat === 'ETHICS' ||
        cat.includes('POLICY') ||
        cat.includes('ETHIC') ||
        slug.includes('policy') ||
        slug.includes('ethics') ||
        slug.includes('plagiarism') ||
        slug.includes('peer-review') ||
        slug.includes('retraction') ||
        slug.includes('conflict-of-interest') ||
        slug.includes('complaints-and-appeals') ||
        slug.includes('research-integrity') ||
        slug.includes('research-misconduct') ||
        slug.includes('data-availability') ||
        slug.includes('authorship') ||
        slug.includes('informed-consent') ||
        slug.includes('copyright') ||
        slug.includes('open-access') ||
        slug.includes('ai-use')
      );
    };

    const autoPolicyChildren: JournalNavLink[] = dedupeLinks(
      dynamicPages
        .filter((p) => p.isVisibleInNav && !BUILT_IN_SLUGS.has(p.baseSlug.toLowerCase()) && isPolicyPage(p))
        .map((p) => ({
          key: `auto-policy-${p.baseSlug}`,
          label: p.title,
          href: `${base}/policies/${p.baseSlug}`,
        })),
    );

    const pagesByHeading = navRes.pagesByHeading || {};

    const buildTree = (parentId: string | null, depth = 0): JournalNavLink[] => {
      if (depth > 3) return [];
      const list = byParent.get(parentId) ?? [];
      return list.flatMap((it): JournalNavLink[] => {
        // Hide menu links pointing to unpublished/deleted custom pages so visitors never hit a 404
        if (it.itemType === 'PAGE' && (!it.pageSlug || !pageBySlug.has(it.pageSlug))) {
          return [];
        }
        const href =
          it.itemType === 'HOME'
            ? base
            : it.itemType === 'PAGE' && it.pageSlug
              ? resolvePageHref(it.pageSlug)
              : it.url || '#';
        let children = buildTree(it.id, depth + 1);

        // Attach Level-2 custom pages directly assigned via headingId
        const assignedPages = (pagesByHeading[it.id] || []).map((pg) => ({
          key: `hp-${pg.id}`,
          label: pg.label,
          href: `${base}/${pg.baseSlug}`,
        }));
        if (assignedPages.length > 0) {
          children = dedupeLinks([...children, ...assignedPages]);
        }

        // Auto-populate empty "Policies" DROPDOWN heading with published policy/ethics pages if none explicitly assigned yet
        if (
          children.length === 0 &&
          it.itemType === 'DROPDOWN' &&
          (it.label.toLowerCase().includes('polic') || (it.url || '').endsWith('/policies'))
        ) {
          children = autoPolicyChildren;
        }

        // Pure DROPDOWN headings with 0 visible published child items stay hidden (no empty dropdowns!)
        if (depth === 0 && it.itemType === 'DROPDOWN' && !it.url && children.length === 0) {
          return [];
        }

        return [
          {
            key: it.id,
            label: it.label,
            href: it.itemType === 'DROPDOWN' && !it.url ? '#' : href,
            openInNewTab: it.openInNewTab,
            children: children.length > 0 ? children : undefined,
          },
        ];
      });
    };

    combinedCoreItems = buildTree(null, 0);
  } else {
    // Seamless fallback to dynamic JournalPages grouping when no custom nav tree has been initialized yet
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

    const dropdownChildrenMap = new Map<string, JournalNavLink[]>();
    const pushChild = (parentKey: string, item: JournalNavLink) => {
      const list = dropdownChildrenMap.get(parentKey) ?? [];
      list.push(item);
      dropdownChildrenMap.set(parentKey, list);
    };

    const isPolicyPage = (p: (typeof visiblePages)[number]) => {
      const cat = (p.category || '').toUpperCase();
      return (
        cat === 'POLICY' ||
        cat === 'ETHICS' ||
        cat.includes('POLICY') ||
        cat.includes('ETHIC') ||
        p.baseSlug.includes('policy') ||
        p.baseSlug.includes('ethics')
      );
    };

    // Route subpages strictly under their parent main page dropdowns — Policies gets ONLY policy/ethics pages!
    for (const p of visiblePages) {
      if (BUILT_IN_SLUGS.has(p.baseSlug.toLowerCase())) continue;

      if (p.navigationGroup.startsWith('dropdown:')) {
        const parentKey = p.navigationGroup.slice('dropdown:'.length);
        pushChild(parentKey, { key: `child-${p.baseSlug}`, label: p.title, href: pageHref(p) });
      } else if (isPolicyPage(p)) {
        // handled in policyItems below
      } else if ((p.category || '').toUpperCase().includes('AUTHOR') || p.baseSlug.includes('manuscript') || p.baseSlug.includes('workflow')) {
        pushChild('author-guidelines', { key: `child-${p.baseSlug}`, label: p.title, href: pageHref(p) });
      } else if (p.navigationGroup !== 'main') {
        // Non-policy general/about/custom pages sit as subpages inside About dropdown instead of creating a separate tab
        pushChild('about', { key: `child-${p.baseSlug}`, label: p.title, href: pageHref(p) });
      }
    }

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

    const mainNavCustomTabs: JournalNavLink[] = visiblePages
      .filter((p) => p.navigationGroup === 'main' && !BUILT_IN_SLUGS.has(p.baseSlug.toLowerCase()))
      .map((p) => ({
        key: `main-${p.baseSlug}`,
        label: p.title,
        href: pageHref(p),
        children: dropdownChildrenMap.get(p.baseSlug),
      }));

    combinedCoreItems = dedupeLinks([...coreItems, ...mainNavCustomTabs]);

    // Policies dropdown contains ONLY genuine policy/ethics pages
    policyItems = dedupeLinks(
      visiblePages
        .filter((p) => !BUILT_IN_SLUGS.has(p.baseSlug.toLowerCase()) && isPolicyPage(p))
        .map((p) => ({
          key: `policy-${p.baseSlug}`,
          label: p.title,
          href: `${base}/policies/${p.baseSlug}`,
        })),
    );

    // No separate "More" dropdown — non-policy pages are attached cleanly as subpages under main page dropdowns
    moreItems = [];
  }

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
