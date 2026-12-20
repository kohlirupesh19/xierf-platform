'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronDown, Menu, Search, X } from 'lucide-react';
import {
  getPublicPageHref,
  type JournalSettingsPublic,
  type PublicPageNavItem,
} from '@ijfma/shared-types';

interface NavDropdownGroup {
  id: 'journals' | 'services' | 'policies' | 'about';
  label: string;
  items: Array<{ label: string; href: string }>;
}

function buildDropdownGroups(pages: PublicPageNavItem[]): NavDropdownGroup[] {
  const EXCLUDED_GLOBAL_POLICY_SLUGS = new Set([
    'about-the-journal',
    'journal-information',
    'editorial-board',
  ]);

  const byCat = (cat: PublicPageNavItem['category']) =>
    pages
      .filter((p) => p.category === cat && !EXCLUDED_GLOBAL_POLICY_SLUGS.has(p.slug))
      .sort((a, b) => a.displayOrder - b.displayOrder || a.title.localeCompare(b.title))
      .map((p) => ({ label: p.title, href: getPublicPageHref(p.slug) }));

  const ethicsPages = byCat('ETHICS');
  const policyPages = byCat('POLICY');
  const authorPages = byCat('AUTHOR');

  const journalsItems = [
    { label: 'Active Journals', href: '/journals' },
    { label: 'Compare Journals', href: '/journals/compare' },
    { label: 'Calls for Papers', href: '/calls-for-papers' },
    { label: 'Special Issues', href: '/special-issues' },
    { label: 'Latest Articles', href: '/articles' },
  ];

  const servicesItems = [
    { label: 'Propose a Journal', href: '/contact' },
    { label: 'Propose a Special Issue', href: '/contact' },
    ...(authorPages.length > 0
      ? authorPages
      : [{ label: 'Author Guidelines', href: '/author-guidelines' }]),
    { label: 'APC & Publication Charges', href: '/apc' },
    { label: 'Search Repository', href: '/search' },
  ];

  const policyItems = [...ethicsPages, ...policyPages];

  const aboutItems = [
    { label: 'About XIERF', href: '/about' },
    { label: 'Research Disciplines', href: '/aim-and-scope' },
    { label: 'Blogs', href: '/blogs' },
    { label: 'Contact Us', href: '/contact' },
  ];

  return [
    { id: 'journals', label: 'Journals', items: journalsItems },
    { id: 'services', label: 'Services', items: servicesItems },
    {
      id: 'policies',
      label: 'Policies',
      items:
        policyItems.length > 0
          ? policyItems
          : [{ label: 'Publication Ethics', href: '/policies/publication-ethics' }],
    },
    { id: 'about', label: 'About', items: aboutItems },
  ];
}

export function JournalHeader({
  pages = [],
}: {
  settings: JournalSettingsPublic;
  pages?: PublicPageNavItem[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const headerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const dropdownGroups = useMemo(() => buildDropdownGroups(pages), [pages]);

  useEffect(() => {
    setOpenMenu(null);
    setMobileOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setMobileOpen(false);
        setSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  const isNavItemActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    setSearchOpen(false);
    router.push(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
  }

  return (
    <header
      ref={headerRef}
      className={`sticky top-0 z-40 w-full border-b border-[#E5E5E5] bg-[#FFFFFF]/95 backdrop-blur-md transition-shadow duration-150 ${
        scrolled ? 'shadow-[0_6px_20px_rgba(5,5,5,0.06)]' : ''
      }`}
    >
      {/* Crisp Dark Utility Strip */}
      <div className="bg-[#050505] text-[#F6F6F6]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-1.5 font-sans text-[12px] sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[#D4D4D4]">
            <span className="inline-flex items-center gap-1.5 font-bold tracking-[0.04em] text-[#FFFFFF]">
              <span className="h-2 w-2 rounded-full bg-[#D8FD34]" aria-hidden="true" />
              XIERF
            </span>
            <span className="text-[#525252]" aria-hidden="true">|</span>
            <span className="hidden md:inline">Excellence, Innovation, Education, Research and Future</span>
            <span className="md:hidden">Academic Publishing</span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/journals/compare" className="hidden text-[#D4D4D4] transition-colors hover:text-[#D8FD34] sm:inline">
              Compare Journals
            </Link>
            <Link href="/contact" className="font-medium text-[#D8FD34] hover:underline">
              Contact Us
            </Link>
          </div>
        </div>
      </div>

      {/* Main Header Row */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex min-h-[4.5rem] items-center justify-between gap-4 py-2.5 lg:py-3">
          {/* Left: XIERF Publisher Logo (dark on light) */}
          <Link
            href="/"
            className="group flex min-w-0 items-center gap-3 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#050505] focus-visible:ring-offset-2"
          >
            <img
              src="/images/branding/xierf-logo.svg"
              alt="XIERF Academic Publishing"
              width={420}
              height={100}
              fetchPriority="high"
              className="hidden h-12 w-auto shrink-0 object-contain sm:block lg:h-14"
            />
            <img
              src="/images/branding/xierf-emblem.svg"
              alt=""
              aria-hidden="true"
              width={120}
              height={120}
              className="h-9 w-9 shrink-0 object-contain sm:hidden"
            />
            <div className="min-w-0 sm:hidden">
              <div className="font-display text-xl font-bold leading-none tracking-[0.12em] text-[#050505]">
                XIERF
              </div>
              <div className="mt-0.5 font-sans text-[9px] font-semibold uppercase tracking-[0.16em] text-[#525252]">
                Academic Publishing
              </div>
            </div>
          </Link>

          {/* Right: Search Toggle + Neon-Lime Pill CTA + Mobile Menu Button */}
          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-expanded={searchOpen}
              aria-controls="header-search-drawer"
              aria-label="Search journals and articles"
              className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-full border border-[#D4D4D4] bg-[#FFFFFF] text-[#050505] transition-colors hover:border-[#050505] hover:bg-[#F6F6F6]"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>

            <Link
              href="/journals"
              className="atomato-btn-primary hidden sm:inline-flex"
            >
              Browse Journals
            </Link>

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
              aria-controls="mobile-site-menu"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-full border border-[#D4D4D4] bg-[#FFFFFF] text-[#050505] hover:border-[#050505] lg:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Desktop Multi-Journal Navigation Row */}
        <nav aria-label="Primary" className="hidden border-t border-[#F0F0F0] lg:flex lg:items-center lg:justify-between">
          <ul className="flex items-center gap-1 py-1.5">
            <li>
              <Link
                href="/"
                aria-current={pathname === '/' ? 'page' : undefined}
                className={`inline-flex items-center rounded-full px-3.5 py-2 font-sans text-[12px] font-medium uppercase tracking-[0.04em] transition-colors ${
                  pathname === '/'
                    ? 'bg-[#050505] font-bold text-[#D8FD34]'
                    : 'text-[#303030] hover:bg-[#F6F6F6] hover:text-[#050505]'
                }`}
              >
                Home
              </Link>
            </li>

            {dropdownGroups.slice(0, 1).map((group) => {
              const isOpen = openMenu === group.id;
              const isGroupActive = group.items.some((i) => isNavItemActive(i.href));
              return (
                <li
                  key={group.id}
                  className="relative"
                  onMouseEnter={() => setOpenMenu(group.id)}
                  onMouseLeave={() => setOpenMenu((cur) => (cur === group.id ? null : cur))}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`nav-dropdown-${group.id}`}
                    onClick={() => setOpenMenu(isOpen ? null : group.id)}
                    className={`inline-flex items-center gap-1 rounded-full px-3.5 py-2 font-sans text-[12px] font-medium uppercase tracking-[0.04em] transition-colors ${
                      isGroupActive
                        ? 'bg-[#D8FD34] font-bold text-[#050505]'
                        : 'text-[#303030] hover:bg-[#F6F6F6] hover:text-[#050505]'
                    }`}
                  >
                    <span>{group.label}</span>
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  {isOpen && (
                    <ul
                      id={`nav-dropdown-${group.id}`}
                      className="absolute left-0 top-full z-50 mt-1 max-h-[75vh] min-w-[16rem] overflow-y-auto rounded-[12px] border border-[#E5E5E5] bg-[#FFFFFF] p-1.5 shadow-[0_12px_32px_rgba(5,5,5,0.12)]"
                    >
                      {group.items.map((item) => (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            aria-current={isNavItemActive(item.href) ? 'page' : undefined}
                            className={`block rounded-[8px] px-3.5 py-2 font-sans text-[14px] transition-colors ${
                              isNavItemActive(item.href)
                                ? 'bg-[#D8FD34] font-bold text-[#050505]'
                                : 'text-[#303030] hover:bg-[#F6F6F6] hover:text-[#050505]'
                            }`}
                          >
                            {item.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}

            <li>
              <Link
                href="/news"
                aria-current={isNavItemActive('/news') ? 'page' : undefined}
                className={`inline-flex items-center rounded-full px-3.5 py-2 font-sans text-[12px] font-medium uppercase tracking-[0.04em] transition-colors ${
                  isNavItemActive('/news')
                    ? 'bg-[#050505] font-bold text-[#D8FD34]'
                    : 'text-[#303030] hover:bg-[#F6F6F6] hover:text-[#050505]'
                }`}
              >
                News &amp; Events
              </Link>
            </li>

            <li>
              <Link
                href="/blogs"
                aria-current={isNavItemActive('/blogs') ? 'page' : undefined}
                className={`inline-flex items-center rounded-full px-3.5 py-2 font-sans text-[12px] font-medium uppercase tracking-[0.04em] transition-colors ${
                  isNavItemActive('/blogs')
                    ? 'bg-[#050505] font-bold text-[#D8FD34]'
                    : 'text-[#303030] hover:bg-[#F6F6F6] hover:text-[#050505]'
                }`}
              >
                Blogs
              </Link>
            </li>

            {dropdownGroups.slice(1).map((group) => {
              const isOpen = openMenu === group.id;
              const isGroupActive = group.items.some((i) => isNavItemActive(i.href));
              return (
                <li
                  key={group.id}
                  className="relative"
                  onMouseEnter={() => setOpenMenu(group.id)}
                  onMouseLeave={() => setOpenMenu((cur) => (cur === group.id ? null : cur))}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`nav-dropdown-${group.id}`}
                    onClick={() => setOpenMenu(isOpen ? null : group.id)}
                    className={`inline-flex items-center gap-1 rounded-full px-3.5 py-2 font-sans text-[12px] font-medium uppercase tracking-[0.04em] transition-colors ${
                      isGroupActive
                        ? 'bg-[#D8FD34] font-bold text-[#050505]'
                        : 'text-[#303030] hover:bg-[#F6F6F6] hover:text-[#050505]'
                    }`}
                  >
                    <span>{group.label}</span>
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  {isOpen && (
                    <ul
                      id={`nav-dropdown-${group.id}`}
                      className="absolute left-0 top-full z-50 mt-1 max-h-[75vh] min-w-[17rem] overflow-y-auto rounded-[12px] border border-[#E5E5E5] bg-[#FFFFFF] p-1.5 shadow-[0_12px_32px_rgba(5,5,5,0.12)]"
                    >
                      {group.items.map((item) => (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            aria-current={isNavItemActive(item.href) ? 'page' : undefined}
                            className={`block rounded-[8px] px-3.5 py-2 font-sans text-[14px] transition-colors ${
                              isNavItemActive(item.href)
                                ? 'bg-[#D8FD34] font-bold text-[#050505]'
                                : 'text-[#303030] hover:bg-[#F6F6F6] hover:text-[#050505]'
                            }`}
                          >
                            {item.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}

            <li>
              <Link
                href="/contact"
                aria-current={isNavItemActive('/contact') ? 'page' : undefined}
                className={`inline-flex items-center rounded-full px-3.5 py-2 font-sans text-[12px] font-medium uppercase tracking-[0.04em] transition-colors ${
                  isNavItemActive('/contact')
                    ? 'bg-[#050505] font-bold text-[#D8FD34]'
                    : 'text-[#303030] hover:bg-[#F6F6F6] hover:text-[#050505]'
                }`}
              >
                Contact
              </Link>
            </li>
          </ul>
        </nav>
      </div>

      {/* Inline Search Drawer */}
      {searchOpen && (
        <div id="header-search-drawer" className="border-t border-[#E5E5E5] bg-[#F7F7F7]">
          <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#525252]" aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search articles, authors, keywords, or DOI across XIERF…"
                  className="atomato-input w-full pl-11 pr-4"
                />
              </div>
              <button type="submit" className="atomato-btn-primary shrink-0">
                Search
              </button>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Close search"
                className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-full border border-[#D4D4D4] bg-[#FFFFFF] text-[#050505] hover:border-[#050505]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav id="mobile-site-menu" aria-label="Mobile" className="border-t border-[#E5E5E5] bg-[#FFFFFF] lg:hidden">
          <div className="mx-auto max-h-[80vh] max-w-7xl divide-y divide-[#F0F0F0] overflow-y-auto px-4 py-3 sm:px-6">
            <Link href="/" className="block py-3 font-sans text-sm font-semibold text-[#050505]">Home</Link>
            {dropdownGroups.map((group) => {
              const expanded = mobileExpanded === group.id;
              return (
                <div key={group.id}>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setMobileExpanded(expanded ? null : group.id)}
                    className="flex w-full items-center justify-between py-3 font-sans text-sm font-semibold text-[#050505]"
                  >
                    <span>{group.label}</span>
                    <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
                  </button>
                  {expanded && (
                    <div className="space-y-1 pb-3 pl-3">
                      {group.items.map((item) => (
                        <Link key={item.href} href={item.href} className="block py-1.5 font-sans text-sm text-[#525252] hover:text-[#050505]">
                          {item.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            <Link href="/news" className="block py-3 font-sans text-sm font-semibold text-[#050505]">News &amp; Events</Link>
            <Link href="/blogs" className="block py-3 font-sans text-sm font-semibold text-[#050505]">Blogs</Link>
            <Link href="/contact" className="block py-3 font-sans text-sm font-semibold text-[#050505]">Contact</Link>
            <div className="py-4">
              <Link href="/journals" className="atomato-btn-primary w-full">
                Browse Journals
              </Link>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
