'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import {
  getPublicPageHref,
  type JournalSettingsPublic,
  type PublicPageNavItem,
} from '@ijfma/shared-types';
import { Breadcrumbs, type BreadcrumbItem } from './Breadcrumbs';

// Journal-specific editorial policies stay inside /journals/[slug]/policies/[policySlug].
const JOURNAL_ONLY_POLICY_SLUGS = new Set([
  'about-the-journal',
  'journal-information',
  'editorial-board',
  'publication-ethics',
  'peer-review-policy',
  'plagiarism-policy',
  'research-integrity',
  'research-misconduct',
  'authorship-and-contributions',
  'conflict-of-interest',
  'retraction-and-corrections',
  'complaints-and-appeals',
  'ai-use-and-disclosure-policy',
  'data-availability-and-reproducibility',
  'human-and-animal-research-ethics',
  'informed-consent',
  'copyright-and-licensing',
  'open-access-policy',
  'author-guidelines',
  'manuscript-preparation',
  'publication-workflow',
  'faq',
]);

export function PolicyLayout({
  title,
  subtitle,
  breadcrumbs,
  pages,
  children,
}: {
  title: string;
  subtitle?: string | null;
  breadcrumbs: BreadcrumbItem[];
  settings?: JournalSettingsPublic;
  pages: PublicPageNavItem[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const commonPolicies = pages
    .filter(
      (p) =>
        (p.category === 'POLICY' || p.category === 'GENERAL') &&
        !JOURNAL_ONLY_POLICY_SLUGS.has(p.slug),
    )
    .sort((a, b) => a.displayOrder - b.displayOrder || a.title.localeCompare(b.title))
    .map((p) => ({ label: p.title, href: getPublicPageHref(p.slug) }));

  const groups: Array<{ heading: string; links: Array<{ label: string; href: string }> }> = [
    {
      heading: 'About XIERF',
      links: [
        { label: 'Overview', href: '/about' },
        { label: 'Vision & Mission', href: '/about#vision' },
        { label: 'Core Values', href: '/about#values' },
        { label: 'Our Activities', href: '/about#activities' },
        { label: 'Governance', href: '/about#governance' },
        { label: 'Contact', href: '/contact' },
      ],
    },
    {
      heading: 'Common Policies',
      links:
        commonPolicies.length > 0
          ? commonPolicies
          : [
              { label: 'Privacy Policy', href: '/policies/privacy-policy' },
              { label: 'Disclaimer & Terms', href: '/policies/disclaimer' },
            ],
    },
    {
      heading: 'Platform',
      links: [
        { label: 'Journals', href: '/journals' },
        { label: 'Blogs', href: '/blogs' },
        { label: 'Initiatives', href: '/initiatives' },
        { label: 'News & Events', href: '/news' },
      ],
    },
  ];

  const renderSidebarLinks = () => (
    <nav aria-label="XIERF Documentation Navigation" className="space-y-7">
      {groups.map(
        (group) =>
          group.links.length > 0 && (
            <div key={group.heading}>
              <h2 className="mb-2.5 px-3 font-sans text-[11px] font-bold uppercase tracking-[0.06em] text-[#525252]">
                {group.heading}
              </h2>
              <ul className="space-y-0.5">
                {group.links.map((link) => {
                  const active = pathname === link.href;
                  return (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => setMobileNavOpen(false)}
                        className={`block rounded-r border-l-2 px-3 py-1.5 font-sans text-sm transition-colors ${
                          active
                            ? 'border-[#050505] bg-[#D8FD34]/35 font-semibold text-[#050505]'
                            : 'border-transparent text-[#525252] hover:bg-[#F7F7F7] hover:text-[#050505]'
                        }`}
                      >
                        {link.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ),
      )}
    </nav>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-8 border-b border-[#E5E5E5] pb-6">
        <Breadcrumbs items={breadcrumbs} />
        <div className="mt-3 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <h1 className="font-display text-3xl font-medium leading-tight tracking-[-0.015em] text-[#050505] sm:text-[2.25rem]">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-2 max-w-3xl font-body text-base leading-relaxed text-[#525252] sm:text-lg">
                {subtitle}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 font-sans text-[11px] font-bold uppercase tracking-[0.05em]">
            <span className="rounded-full bg-[#050505] px-3.5 py-1 text-[#D8FD34]">
              XIERF Organization
            </span>
          </div>
        </div>
      </div>

      <div className="mb-6 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileNavOpen((v) => !v)}
          aria-expanded={mobileNavOpen}
          className="flex w-full items-center justify-between rounded-[12px] border border-[#E5E5E5] bg-white px-4 py-3 font-sans text-sm font-semibold text-[#050505]"
        >
          <span>XIERF Navigation &amp; Policies</span>
          <ChevronDown
            className={`h-4 w-4 transition-transform ${mobileNavOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
        {mobileNavOpen && (
          <div className="mt-2 rounded-[12px] border border-[#E5E5E5] bg-white p-4">
            {renderSidebarLinks()}
          </div>
        )}
      </div>

      <div className="flex flex-col items-start gap-8 lg:flex-row lg:gap-12">
        <aside className="hidden w-[260px] shrink-0 lg:sticky lg:top-24 lg:block">
          {renderSidebarLinks()}
        </aside>
        <div className="w-full min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
