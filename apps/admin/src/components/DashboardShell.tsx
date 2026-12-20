'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookCopy,
  BookOpen,
  Building2,
  CalendarClock,
  ExternalLink,
  FileText,
  FolderOpen,
  LayoutDashboard,
  Library,
  LogOut,
  Megaphone,
  Menu,
  Newspaper,
  ScrollText,
  Settings,
  Shield,
  Sparkles,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { PERMISSIONS, type PermissionCode } from '@ijfma/shared-types';
import { WEBSITE_URL } from '@/lib/api';
import { useAuth } from './AuthContext';
import { JournalSelector } from './JournalSelector';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: PermissionCode;
}

interface NavSection {
  heading: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    heading: 'Main Website (XIERF)',
    items: [
      { label: 'Overview', href: '/', icon: LayoutDashboard },
      { label: 'Blogs', href: '/blogs', icon: Newspaper, permission: PERMISSIONS.ANNOUNCEMENTS_MANAGE },
      { label: 'Main Site Policies', href: '/pages', icon: ScrollText, permission: PERMISSIONS.PAGES_MANAGE },
      { label: 'Announcements', href: '/announcements', icon: Megaphone, permission: PERMISSIONS.ANNOUNCEMENTS_MANAGE },
      { label: 'Media Library', href: '/media', icon: FolderOpen, permission: PERMISSIONS.MEDIA_MANAGE },
      { label: 'Publisher Settings', href: '/publisher-settings', icon: Building2, permission: PERMISSIONS.PUBLISHER_MANAGE },
    ],
  },
  {
    heading: 'Journals',
    items: [
      { label: 'Journals & Builder', href: '/journals', icon: Library, permission: PERMISSIONS.JOURNALS_MANAGE },
      { label: 'Volumes', href: '/volumes', icon: BookCopy, permission: PERMISSIONS.VOLUMES_MANAGE },
      { label: 'Issues', href: '/issues', icon: BookOpen, permission: PERMISSIONS.ISSUES_MANAGE },
      { label: 'Articles', href: '/articles', icon: FileText, permission: PERMISSIONS.ARTICLES_MANAGE },
      { label: 'Editorial Board', href: '/editorial-board', icon: Users, permission: PERMISSIONS.EDITORIAL_MANAGE },
      { label: 'Special Issues', href: '/special-issues', icon: Sparkles, permission: PERMISSIONS.SPECIAL_ISSUES_MANAGE },
      { label: 'Calls for Papers', href: '/calls-for-papers', icon: CalendarClock, permission: PERMISSIONS.CALLS_MANAGE },
    ],
  },
  {
    heading: 'Administration',
    items: [
      { label: 'Administrators', href: '/administrators', icon: UserCog, permission: PERMISSIONS.ADMINS_MANAGE },
      { label: 'Audit Logs', href: '/audit-logs', icon: Shield, permission: PERMISSIONS.AUDIT_READ },
    ],
  },
];

export function DashboardShell({
  title,
  breadcrumb,
  actions,
  children,
}: {
  title: string;
  breadcrumb?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user, loading, logout, hasPermission } = useAuth();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface text-sm text-ink-muted">
        Verifying administrator session…
      </div>
    );
  }

  if (!user) return null;

  const visibleSections = NAV_SECTIONS.map((sec) => ({
    ...sec,
    items: sec.items.filter((item) => !item.permission || hasPermission(item.permission)),
  })).filter((sec) => sec.items.length > 0);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-navy-950 text-slate-200">
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <Link href="/" className="min-w-0">
          <div className="text-sm font-bold tracking-[0.14em] text-white">XIERF ADMIN</div>
          <div className="truncate text-[11px] text-gold-500">Publisher Console</div>
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
          className="text-slate-400 hover:text-white lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Dashboard" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {visibleSections.map((section) => (
          <div key={section.heading}>
            <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
              {section.heading}
            </p>
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === '/'
                    ? pathname === '/'
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setSidebarOpen(false)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-3 rounded px-3 py-2 text-sm font-medium transition ${
                      active
                        ? 'bg-navy-800 text-white border-l-2 border-gold-500'
                        : 'text-slate-300 hover:bg-navy-900 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-800 p-3 text-xs">
        <Link
          href="/account"
          className="flex items-center justify-between rounded px-3 py-2 text-slate-300 hover:bg-navy-900 hover:text-white"
        >
          <span className="truncate font-medium">{user.fullName}</span>
          <span className="text-[10px] uppercase text-gold-500">Account</span>
        </Link>
        <a
          href={WEBSITE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 flex items-center gap-2 rounded px-3 py-2 text-slate-300 hover:bg-navy-900 hover:text-white"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          View Public Website
        </a>
        <button
          type="button"
          onClick={() => void logout()}
          className="mt-1 flex w-full items-center gap-2 rounded px-3 py-2 text-left text-red-300 hover:bg-red-950/50 hover:text-red-200"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-surface">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

      {/* Mobile sidebar drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 shrink-0">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Close navigation backdrop"
            className="flex-1 bg-black/50"
            onClick={() => setSidebarOpen(false)}
          />
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-border-hairline bg-white px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="rounded border border-border-hairline p-1.5 text-navy-900 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              {breadcrumb && (
                <p className="truncate text-[11px] font-medium uppercase tracking-wider text-ink-muted">
                  {breadcrumb}
                </p>
              )}
              <h1 className="truncate text-lg font-bold text-navy-900">{title}</h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            {/^\/(journals|volumes|issues|articles|editorial-board|special-issues|calls-for-papers|settings)(\/|$)/.test(pathname) && (
              <JournalSelector compact />
            )}
            <div className="hidden text-right sm:block">
              <div className="text-xs font-semibold text-navy-900">{user.email}</div>
              <div className="text-[11px] text-ink-muted">{user.roles.join(', ')}</div>
            </div>
            {actions}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
