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

export function PolicyLayout({
  title,
  subtitle,
  breadcrumbs,
  settings,
  pages,
  children,
}: {
  title: string;
  subtitle?: string | null;
  breadcrumbs: BreadcrumbItem[];
  settings: JournalSettingsPublic;
  pages: PublicPageNavItem[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const byCat = (cat: PublicPageNavItem['category']) =>
    pages
      .filter((p) => p.category === cat)
      .sort((a, b) => a.displayOrder - b.displayOrder || a.title.localeCompare(b.title))
      .map((p) => ({ label: p.title, href: getPublicPageHref(p.slug) }));

  const groups: Array<{ heading: string; links: Array<{ label: string; href: string }> }> = [
    {
      heading: 'About',
      links: [
        ...(byCat('ABOUT').length > 0 ? byCat('ABOUT') : [{ label: 'About the Journal', href: '/about' }]),
        { label: 'Aim and Scope', href: '/aim-and-scope' },
        { label: 'Editorial Board', href: '/editorial-team' },
        { label: 'Journal Information', href: '/journal-information' },
      ],
    },
    {
      heading: 'Policies & Ethics',
      links: [...byCat('ETHICS'), ...byCat('POLICY')],
    },
    {
      heading: 'For Authors',
      links: [
        ...(byCat('AUTHOR').length > 0 ? byCat('AUTHOR') : [{ label: 'Author Guidelines', href: '/author-guidelines' }]),
        { label: 'Submission Process', href: '/submission' },
        { label: 'Article Processing Charges', href: '/apc' },
      ],
    },
  ];

  const renderSidebarLinks = () => (
    <nav aria-label="Editorial Documentation Navigation" className="space-y-7">
      {groups.map(
        (group) =>
          group.links.length > 0 && (
            <div key={group.heading}>
              <h2 className="mb-2.5 px-3 font-sans text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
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
                            ? 'border-gold-500 bg-surface font-semibold text-navy-900'
                            : 'border-transparent text-ink-muted hover:bg-surface hover:text-navy-900'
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
      {/* Breadcrumb & Compact Document Header */}
      <div className="mb-8 border-b border-border-hairline pb-6">
        <Breadcrumbs items={breadcrumbs} />
        <div className="mt-3 flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <h1 className="font-serif text-3xl font-semibold leading-tight tracking-[-0.015em] text-navy-950 sm:text-[2rem]">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-2 max-w-3xl font-body text-base leading-relaxed text-ink-muted sm:text-lg">
                {subtitle}
              </p>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 font-sans text-[11px] font-semibold uppercase tracking-[0.05em]">
            {settings.issnOnline && (
              <span className="rounded border border-border-hairline bg-surface px-3 py-1 text-navy-900">
                ISSN {settings.issnOnline} (Online)
              </span>
            )}
            <span className="rounded border border-gold-500/70 bg-white px-3 py-1 text-navy-800">
              Open Access
            </span>
          </div>
        </div>
      </div>

      {/* Mobile Sidebar Disclosure */}
      <div className="mb-6 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileNavOpen((v) => !v)}
          aria-expanded={mobileNavOpen}
          className="flex w-full items-center justify-between rounded border border-border-hairline bg-white px-4 py-3 font-sans text-sm font-semibold text-navy-900"
        >
          <span>Journal Documentation &amp; Policies</span>
          <ChevronDown
            className={`h-4 w-4 transition-transform ${mobileNavOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
        {mobileNavOpen && (
          <div className="mt-2 rounded border border-border-hairline bg-white p-4">
            {renderSidebarLinks()}
          </div>
        )}
      </div>

      {/* Two-Column Editorial Documentation Layout */}
      <div className="flex flex-col items-start gap-8 lg:flex-row lg:gap-12">
        <aside className="hidden w-[260px] shrink-0 lg:sticky lg:top-24 lg:block">
          {renderSidebarLinks()}
        </aside>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
