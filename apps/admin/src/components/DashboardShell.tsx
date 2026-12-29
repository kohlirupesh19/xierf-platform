'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  Bell,
  BookCopy,
  BookOpen,
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ExternalLink,
  FileText,
  FolderOpen,
  GitFork,
  Layers,
  LayoutDashboard,
  Library,
  LogOut,
  Megaphone,
  Menu,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  ScrollText,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { PERMISSIONS, type PermissionCode, type WorkspaceOption } from '@ijfma/shared-types';
import { apiRequest, WEBSITE_URL } from '@/lib/api';
import { useAuth } from './AuthContext';
import { InternalLink } from './InternalLink';
import { JournalSelector } from './JournalSelector';
import { getPortalMode, isDevAuthDisabledClient, PORTAL_URLS } from '@/lib/portal-mode';

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: PermissionCode;
  exact?: boolean;
}

interface NavSection {
  key: string;
  heading: string;
  items: NavItem[];
}

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

const STORAGE_COLLAPSED_GROUPS = 'xierf_nav_collapsed_groups_v1';
const STORAGE_COMPACT_RAIL = 'xierf_nav_compact_rail_v1';

function buildNavForUser(
  roles: string[],
  hasPermission: (p: PermissionCode) => boolean,
): NavSection[] {
  const isSuperAdmin = roles.includes('SUPER_ADMIN');
  const isChiefEditor = roles.includes('CHIEF_EDITOR');
  const isBoardOrEditor = roles.some((r) =>
    ['MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD'].includes(r),
  );
  const isLegacyStaff = roles.some((r) =>
    ['PUBLISHER_ADMIN', 'JOURNAL_ADMIN', 'CONTENT_ADMIN', 'CONTENT_EDITOR', 'READ_ONLY_AUDITOR'].includes(r),
  );
  const isReviewer = roles.includes('REVIEWER');
  const isAuthor = roles.includes('AUTHOR');

  // 1. SUPER ADMIN — Simple, plain-word sidebar (easy for anyone to use)
  if (isSuperAdmin) {
    return [
      {
        key: 'home',
        heading: 'Home',
        items: [
          { label: 'Home', href: '/platform-admin', icon: LayoutDashboard, exact: true },
          { label: 'Volumes & Articles', href: '/platform-admin/publications', icon: BookOpen },
          { label: 'Ask for Changes', href: '/platform-admin/reviews', icon: ClipboardCheck },
          { label: 'Stats', href: '/platform-admin/analytics', icon: BarChart3 },
        ],
      },
      {
        key: 'journals-people',
        heading: 'Journals',
        items: [
          { label: 'Check Journals', href: '/platform-admin/journal-monitoring', icon: Layers },
          { label: 'Chief Editors', href: '/platform-admin/assignments', icon: UserCheck },
          { label: 'Users', href: '/administrators', icon: UserCog },
          { label: 'Rules', href: '/platform-admin/policies', icon: Scale },
        ],
      },
      {
        key: 'main-website',
        heading: 'Main Website',
        items: [
          { label: 'Website Home', href: '/', icon: Layers, exact: true },
          { label: 'Policies', href: '/pages', icon: ScrollText },
          { label: 'Blog & News', href: '/blogs', icon: Newspaper },
          { label: 'Notices', href: '/announcements', icon: Megaphone },
          { label: 'Files & Images', href: '/media', icon: FolderOpen },
          { label: 'Site Settings', href: '/publisher-settings', icon: Building2 },
        ],
      },
      {
        key: 'messages-safety',
        heading: 'Messages & Safety',
        items: [
          { label: 'Messages', href: '/platform-admin/messages', icon: Bell },
          { label: 'History', href: '/platform-admin/activity', icon: ScrollText },
          { label: 'Sign-in Safety', href: '/security', icon: ShieldCheck },
          { label: 'My Account', href: '/account', icon: Settings },
        ],
      },
    ];
  }

  // 2. CHIEF EDITOR — Simple, plain-word sidebar for assigned journal
  if (isChiefEditor) {
    const pubItems: NavItem[] = [];
    if (hasPermission(PERMISSIONS.VOLUMES_MANAGE)) pubItems.push({ label: 'Volumes', href: '/volumes', icon: BookCopy });
    if (hasPermission(PERMISSIONS.ISSUES_MANAGE)) pubItems.push({ label: 'Issues', href: '/issues', icon: BookOpen });
    if (hasPermission(PERMISSIONS.ARTICLES_MANAGE)) pubItems.push({ label: 'Articles', href: '/articles', icon: FileText });
    if (hasPermission(PERMISSIONS.MEDIA_MANAGE)) pubItems.push({ label: 'Files & Images', href: '/media', icon: FolderOpen });

    const sections: NavSection[] = [
      {
        key: 'ce-journal',
        heading: 'My Journal',
        items: [
          { label: 'Home', href: '/editorial', icon: Scale, exact: true },
          { label: 'Change Requests', href: '/editorial?tab=feedback', icon: Bell },
          { label: 'Pages', href: '/editorial?tab=pages', icon: ScrollText },
          { label: 'Menu', href: '/editorial?tab=navigation', icon: Layers },
          { label: 'Journal Info', href: '/editorial?tab=profile', icon: Building2 },
        ],
      },
      {
        key: 'ce-work',
        heading: 'Work & Team',
        items: [
          { label: 'Tasks', href: '/editorial?tab=tasks', icon: ClipboardCheck },
          { label: 'Papers', href: '/editorial?tab=manuscripts', icon: FileText },
          { label: 'Team', href: '/editorial?tab=board', icon: Users },
          { label: 'Reviewers', href: '/editorial?tab=reviewers', icon: UserCheck },
          { label: 'Stats', href: '/editorial?tab=analytics', icon: BarChart3 },
        ],
      },
    ];
    if (pubItems.length > 0) {
      sections.push({ key: 'ce-books', heading: 'Publishing', items: pubItems });
    }
    if (isAuthor) {
      sections.push({
        key: 'ce-author',
        heading: 'My Papers',
        items: [{ label: 'My Submissions', href: '/author', icon: FileText }],
      });
    }
    sections.push({
      key: 'ce-account',
      heading: 'Account',
      items: [{ label: 'My Account', href: '/account', icon: Settings }],
    });
    return sections;
  }

  // 3. EDITORIAL BOARD / EDITOR
  if (isBoardOrEditor) {
    const items: NavItem[] = [{ label: 'My Tasks & Papers', href: '/board', icon: ClipboardCheck }];
    if (hasPermission(PERMISSIONS.VOLUMES_MANAGE)) items.push({ label: 'Volumes', href: '/volumes', icon: BookCopy });
    if (hasPermission(PERMISSIONS.ISSUES_MANAGE)) items.push({ label: 'Issues', href: '/issues', icon: BookOpen });
    if (hasPermission(PERMISSIONS.ARTICLES_MANAGE)) items.push({ label: 'Articles', href: '/articles', icon: FileText });
    const sections: NavSection[] = [{ key: 'board-ws', heading: 'My Work', items }];
    if (isReviewer) {
      sections.push({ key: 'rev-ws', heading: 'Reviews', items: [{ label: 'Papers to Review', href: '/reviewer', icon: ClipboardCheck }] });
    }
    if (isAuthor) {
      sections.push({ key: 'auth-ws', heading: 'My Papers', items: [{ label: 'My Submissions', href: '/author', icon: FileText }] });
    }
    sections.push({ key: 'acc', heading: 'Account', items: [{ label: 'My Account', href: '/account', icon: Settings }] });
    return sections;
  }

  // 4. LEGACY PUBLISHING STAFF (Permission-filtered, NO Super Admin Main Website CMS mutating links)
  if (isLegacyStaff) {
    const ops: NavItem[] = [{ label: 'Home', href: '/', icon: LayoutDashboard, exact: true }];
    if (hasPermission(PERMISSIONS.JOURNALS_MANAGE)) ops.push({ label: 'Journals', href: '/journals', icon: Library });
    if (hasPermission(PERMISSIONS.VOLUMES_MANAGE)) ops.push({ label: 'Volumes', href: '/volumes', icon: BookCopy });
    if (hasPermission(PERMISSIONS.ISSUES_MANAGE)) ops.push({ label: 'Issues', href: '/issues', icon: BookOpen });
    if (hasPermission(PERMISSIONS.ARTICLES_MANAGE)) ops.push({ label: 'Articles', href: '/articles', icon: FileText });
    if (hasPermission(PERMISSIONS.EDITORIAL_MANAGE)) ops.push({ label: 'Team', href: '/editorial-board', icon: Users });
    if (hasPermission(PERMISSIONS.SPECIAL_ISSUES_MANAGE)) ops.push({ label: 'Special Issues', href: '/special-issues', icon: Sparkles });
    if (hasPermission(PERMISSIONS.CALLS_MANAGE)) ops.push({ label: 'Calls for Papers', href: '/calls-for-papers', icon: CalendarClock });
    if (hasPermission(PERMISSIONS.MEDIA_MANAGE)) ops.push({ label: 'Files & Images', href: '/media', icon: FolderOpen });
    if (hasPermission(PERMISSIONS.AUDIT_READ)) ops.push({ label: 'History', href: '/audit-logs', icon: Shield });
    return [
      { key: 'staff-ops', heading: 'Publishing', items: ops },
      { key: 'acc', heading: 'Account', items: [{ label: 'My Account', href: '/account', icon: Settings }] },
    ];
  }

  // 5. REVIEWER & / OR AUTHOR (Strictly isolated)
  const isolated: NavSection[] = [];
  if (isReviewer) {
    isolated.push({
      key: 'rev',
      heading: 'My Reviews',
      items: [{ label: 'Papers to Review', href: '/reviewer', icon: ClipboardCheck }],
    });
  }
  if (isAuthor) {
    isolated.push({
      key: 'auth',
      heading: 'My Papers',
      items: [{ label: 'My Submissions', href: '/author', icon: FileText }],
    });
  }
  isolated.push({
    key: 'acc',
    heading: 'Account',
    items: [{ label: 'My Account', href: '/account', icon: Settings }],
  });
  return isolated;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? '')
    .join('') || 'U';
}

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
  const { user, loading, logout, hasPermission, switchDevEditorialRole } = useAuth();
  const portalMode = getPortalMode();
  const devBypass = isDevAuthDisabledClient();
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [navQuery, setNavQuery] = useState('');
  const [currentSearch, setCurrentSearch] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setCurrentSearch(window.location.search || '');
    }
  }, [pathname]);

  const [workspaces, setWorkspaces] = useState<WorkspaceOption[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  // Restore sidebar preferences from localStorage
  useEffect(() => {
    try {
      const savedGroups = localStorage.getItem(STORAGE_COLLAPSED_GROUPS);
      if (savedGroups) setCollapsedGroups(JSON.parse(savedGroups));
      const savedCompact = localStorage.getItem(STORAGE_COMPACT_RAIL);
      if (savedCompact === 'true') setCompact(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(STORAGE_COLLAPSED_GROUPS, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleCompact = () => {
    setCompact((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_COMPACT_RAIL, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiRequest<{ unreadCount: number; data: NotificationItem[] }>(
        '/auth/notifications',
      );
      setNotifications(res.data);
      setUnreadCount(res.unreadCount);
    } catch {
      // non-fatal
    }
  }, []);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    void apiRequest<{ workspaces: WorkspaceOption[] }>('/auth/workspaces')
      .then((res) => setWorkspaces(res.workspaces))
      .catch(() => undefined);
    void loadNotifications();
  }, [userId, loadNotifications]);

  // Close popovers on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const markRead = async (id: string) => {
    try {
      await apiRequest(`/auth/notifications/${id}/read`, { method: 'POST' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const navSections = useMemo(() => {
    if (!user) return [];
    const base = buildNavForUser(user.roles, hasPermission);
    const q = navQuery.trim().toLowerCase();
    if (!q) return base;
    return base
      .map((sec) => ({
        ...sec,
        items: sec.items.filter(
          (item) =>
            item.label.toLowerCase().includes(q) || sec.heading.toLowerCase().includes(q),
        ),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [user, hasPermission, navQuery]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface text-sm text-ink-muted">
        Verifying session…
      </div>
    );
  }

  if (!user) return null;

  const primaryRoleLabel = user.roles[0]?.replace(/_/g, ' ') || 'User';
  const showJournalSelector =
    /^\/(journals|volumes|issues|articles|editorial-board|special-issues|calls-for-papers|media|settings)(\/|$)/.test(
      pathname,
    );

  const isActiveHref = (item: NavItem) => {
    const [clean, queryPart] = item.href.split('?');
    if (queryPart) {
      if (pathname !== clean) return false;
      const expected = new URLSearchParams(queryPart);
      const actual = new URLSearchParams(currentSearch);
      for (const [k, v] of expected.entries()) {
        if (actual.get(k) !== v) return false;
      }
      return true;
    }
    if (item.exact || clean === '/') {
      return pathname === clean && (!currentSearch || currentSearch === '?');
    }
    if (pathname === clean) {
      // Do not also highlight parent link when a specific query-tab sibling is active
      if (clean === '/platform-admin/reviews' && /status=|overdue=|priority=|resourceType=/.test(currentSearch)) {
        return false;
      }
      if (clean === '/editorial' && /tab=/.test(currentSearch)) {
        return false;
      }
      return true;
    }
    return pathname.startsWith(`${clean}/`);
  };

  const sidebarContent = (isMobileDrawer = false) => {
    const narrow = compact && !isMobileDrawer;
    return (
      <div className="flex h-full flex-col bg-navy-950 text-slate-200">
        {/* Brand header */}
        <div className={`flex items-center border-b border-slate-800/80 py-4 ${narrow ? 'justify-center px-2' : 'justify-between px-4'}`}>
          <Link href={user.roles.includes('SUPER_ADMIN') ? '/platform-admin' : user.roles.includes('CHIEF_EDITOR') ? '/editorial' : '/'} className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-gold-500/20 text-xs font-extrabold text-gold-400 ring-1 ring-gold-500/40">
              X
            </span>
            {!narrow && (
              <div className="min-w-0">
                <div className="truncate text-xs font-bold tracking-[0.14em] text-white">
                  {portalMode === 'admin'
                    ? 'XIERF ADMIN'
                    : portalMode === 'editorial'
                      ? 'XIERF EDITORIAL'
                      : portalMode === 'reviewer'
                        ? 'XIERF REVIEWER'
                        : 'XIERF CONSOLE'}
                </div>
                <div className="truncate text-[10px] font-medium text-gold-500">
                  {portalMode === 'admin'
                    ? 'Super Admin (:3001)'
                    : portalMode === 'editorial'
                      ? 'Chief & Board (:3002)'
                      : portalMode === 'reviewer'
                        ? 'Reviewer (:3003)'
                        : 'Publishing Console'}
                </div>
              </div>
            )}
          </Link>
          {isMobileDrawer && (
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Close sidebar"
              className="text-slate-400 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Navigation search */}
        {!narrow && (
          <div className="px-3 pt-3 pb-1">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
              <input
                type="search"
                value={navQuery}
                onChange={(e) => setNavQuery(e.target.value)}
                placeholder="Search navigation…"
                aria-label="Search navigation"
                className="w-full rounded-md border border-slate-800 bg-navy-900/70 py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-gold-500 focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Nav sections */}
        <nav aria-label="Dashboard navigation" className="flex-1 space-y-3 overflow-y-auto px-2.5 py-3">
          {navSections.map((section) => {
            const isCollapsed = !navQuery && Boolean(collapsedGroups[section.key]) && !narrow;
            return (
              <div key={section.key}>
                {!narrow && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(section.key)}
                    aria-expanded={!isCollapsed}
                    className="mb-1 flex w-full items-center justify-between rounded px-2 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 transition hover:text-slate-200"
                  >
                    <span className="truncate">{section.heading}</span>
                    {isCollapsed ? (
                      <ChevronRight className="h-3 w-3 shrink-0" />
                    ) : (
                      <ChevronDown className="h-3 w-3 shrink-0" />
                    )}
                  </button>
                )}
                {!isCollapsed && (
                  <div className="space-y-0.5">
                    {section.items.map((item) => {
                      const Icon = item.icon;
                      const active = isActiveHref(item);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          title={narrow ? item.label : undefined}
                          onClick={() => {
                            setSidebarOpen(false);
                            const qIdx = item.href.indexOf('?');
                            setCurrentSearch(qIdx >= 0 ? item.href.slice(qIdx) : '');
                          }}
                          aria-current={active ? 'page' : undefined}
                          className={`flex items-center rounded-md py-2 text-[13px] font-medium transition ${
                            narrow ? 'justify-center px-2' : 'gap-2.5 px-2.5'
                          } ${
                            active
                              ? 'bg-navy-800 text-white shadow-inner ring-1 ring-gold-500/30'
                              : 'text-slate-300 hover:bg-navy-900 hover:text-white'
                          }`}
                        >
                          <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-gold-400' : 'text-slate-400'}`} />
                          {!narrow && <span className="truncate">{item.label}</span>}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
          {navSections.length === 0 && !narrow && (
            <p className="px-3 py-4 text-center text-xs text-slate-500">No matching menu items.</p>
          )}
        </nav>

        {/* Bottom quick actions */}
        <div className="border-t border-slate-800/80 p-2.5 text-xs">
          <a
            href={WEBSITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            title={narrow ? 'View Public Website' : undefined}
            className={`flex items-center rounded-md py-2 text-slate-300 hover:bg-navy-900 hover:text-white ${narrow ? 'justify-center px-2' : 'gap-2 px-2.5'}`}
          >
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            {!narrow && <span>Public Website</span>}
          </a>
          <button
            type="button"
            onClick={() => void logout()}
            title={narrow ? 'Sign Out' : undefined}
            className={`mt-0.5 flex w-full items-center rounded-md py-2 text-red-300 hover:bg-red-950/50 hover:text-red-200 ${narrow ? 'justify-center px-2' : 'gap-2 px-2.5 text-left'}`}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {!narrow && <span>Sign Out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen w-full overflow-x-clip bg-surface">
      {/* Desktop sidebar */}
      <aside className={`hidden shrink-0 transition-[width] duration-200 lg:block ${compact ? 'w-[72px]' : 'w-64'}`}>
        <div className="sticky top-0 h-screen">{sidebarContent(false)}</div>
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 max-w-[85vw] shrink-0">{sidebarContent(true)}</div>
          <button
            type="button"
            aria-label="Close navigation backdrop"
            className="flex-1 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
          />
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-border-hairline bg-white/95 px-3 py-2.5 backdrop-blur sm:gap-3 sm:px-6">
          {/* Left: toggle + breadcrumb + title */}
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="rounded-md border border-border-hairline p-1.5 text-navy-900 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleCompact}
              aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden rounded-md border border-border-hairline p-1.5 text-slate-600 hover:bg-slate-50 hover:text-navy-900 lg:inline-flex"
            >
              {compact ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
            <div className="min-w-0">
              {breadcrumb && (
                <p className="truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                  {breadcrumb}
                </p>
              )}
              <h1 className="truncate text-base font-bold text-navy-900 sm:text-lg">{title}</h1>
            </div>
          </div>

          {/* Right: dev portal switcher + journal selector + notifications + profile menu */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            {devBypass && (
              <div className="hidden items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-1 text-[10px] font-bold text-amber-900 xl:flex">
                <span className="px-1 uppercase tracking-wider">Auth Off</span>
                <a href={PORTAL_URLS.admin} className={`rounded px-1.5 py-0.5 ${portalMode === 'admin' ? 'bg-navy-900 text-white' : 'hover:bg-amber-200/70'}`}>Admin :3001</a>
                <a href={PORTAL_URLS.editorial} className={`rounded px-1.5 py-0.5 ${portalMode === 'editorial' ? 'bg-navy-900 text-white' : 'hover:bg-amber-200/70'}`}>Editorial :3002</a>
                <a href={PORTAL_URLS.reviewer} className={`rounded px-1.5 py-0.5 ${portalMode === 'reviewer' ? 'bg-navy-900 text-white' : 'hover:bg-amber-200/70'}`}>Reviewer :3003</a>
              </div>
            )}
            {switchDevEditorialRole && (
              <div className="hidden items-center gap-1 rounded-md border border-sky-300 bg-sky-50 p-0.5 text-[10px] font-bold sm:flex">
                <button
                  type="button"
                  onClick={() => void switchDevEditorialRole('CHIEF_EDITOR')}
                  className={`rounded px-2 py-1 ${user.roles.includes('CHIEF_EDITOR') ? 'bg-navy-900 text-white' : 'text-navy-900 hover:bg-sky-100'}`}
                >
                  Chief Editor
                </button>
                <button
                  type="button"
                  onClick={() => void switchDevEditorialRole('EDITORIAL_BOARD')}
                  className={`rounded px-2 py-1 ${user.roles.includes('EDITORIAL_BOARD') ? 'bg-navy-900 text-white' : 'text-navy-900 hover:bg-sky-100'}`}
                >
                  Board Member
                </button>
              </div>
            )}
            {showJournalSelector && (
              <div className="hidden md:block">
                <JournalSelector compact />
              </div>
            )}

            {/* Notifications bell */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  setProfileOpen(false);
                }}
                aria-label="Notifications"
                className="relative rounded-md border border-border-hairline bg-white p-2 text-slate-600 transition hover:bg-slate-50 hover:text-navy-900"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-lg border border-border-hairline bg-white shadow-xl">
                  <div className="flex items-center justify-between border-b border-border-hairline px-3.5 py-2.5">
                    <span className="text-xs font-bold text-navy-900">Notifications</span>
                    <span className="text-[11px] text-ink-muted">{unreadCount} unread</span>
                  </div>
                  <div className="max-h-80 divide-y divide-border-hairline overflow-y-auto">
                    {notifications.slice(0, 8).map((n) => (
                      <div
                        key={n.id}
                        className={`px-3.5 py-2.5 text-xs ${n.isRead ? 'bg-white' : 'bg-sky-50/60'}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-navy-900">{n.title}</p>
                          {!n.isRead && (
                            <button
                              type="button"
                              onClick={() => void markRead(n.id)}
                              className="shrink-0 text-[10px] font-semibold text-navy-800 hover:underline"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-600">{n.message}</p>
                        <InternalLink
                          href={n.linkUrl}
                          onClick={() => {
                            setNotifOpen(false);
                            if (!n.isRead) void markRead(n.id);
                          }}
                          className="mt-1 inline-block text-[11px] font-semibold text-navy-900 hover:underline"
                        >
                          Open →
                        </InternalLink>
                      </div>
                    ))}
                    {notifications.length === 0 && (
                      <p className="px-4 py-8 text-center text-xs text-ink-muted">No notifications yet.</p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile menu */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((o) => !o);
                  setNotifOpen(false);
                }}
                aria-label="Account menu"
                className="flex items-center gap-2 rounded-md border border-border-hairline bg-white py-1 pl-1.5 pr-2.5 transition hover:bg-slate-50"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-md bg-navy-900 text-[11px] font-bold text-gold-400">
                  {getInitials(user.fullName)}
                </span>
                <span className="hidden text-left sm:block">
                  <span className="block max-w-[140px] truncate text-xs font-semibold leading-tight text-navy-900">
                    {user.fullName}
                  </span>
                  <span className="block max-w-[140px] truncate text-[10px] uppercase tracking-wide text-ink-muted">
                    {primaryRoleLabel}
                  </span>
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-lg border border-border-hairline bg-white p-1.5 shadow-xl">
                  <div className="border-b border-border-hairline px-3 py-2">
                    <p className="truncate text-xs font-bold text-navy-900">{user.fullName}</p>
                    <p className="truncate text-[11px] text-ink-muted">{user.email}</p>
                  </div>
                  {workspaces.length > 1 && (
                    <div className="border-b border-border-hairline py-1">
                      <p className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                        Switch Workspace
                      </p>
                      {workspaces.map((w) => (
                        <Link
                          key={w.key}
                          href={w.href}
                          onClick={() => setProfileOpen(false)}
                          className="block rounded px-3 py-1.5 text-xs font-medium text-navy-900 hover:bg-slate-50"
                        >
                          {w.label}
                        </Link>
                      ))}
                    </div>
                  )}
                  <Link
                    href="/account"
                    onClick={() => setProfileOpen(false)}
                    className="mt-1 flex items-center gap-2 rounded px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Settings className="h-3.5 w-3.5" /> Account &amp; Security
                  </Link>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    <LogOut className="h-3.5 w-3.5" /> Sign Out
                  </button>
                </div>
              )}
            </div>

            {actions && <div className="hidden items-center gap-2 xl:flex">{actions}</div>}
          </div>
        </header>

        {(actions || switchDevEditorialRole) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline bg-white px-3 py-2 sm:justify-end sm:px-6 xl:hidden">
            {switchDevEditorialRole && (
              <div className="flex items-center gap-1 rounded-md border border-sky-300 bg-sky-50 p-0.5 text-[10px] font-bold sm:hidden">
                <button
                  type="button"
                  onClick={() => void switchDevEditorialRole('CHIEF_EDITOR')}
                  className={`rounded px-2 py-1 ${user.roles.includes('CHIEF_EDITOR') ? 'bg-navy-900 text-white' : 'text-navy-900 hover:bg-sky-100'}`}
                >
                  Chief Editor
                </button>
                <button
                  type="button"
                  onClick={() => void switchDevEditorialRole('EDITORIAL_BOARD')}
                  className={`rounded px-2 py-1 ${user.roles.includes('EDITORIAL_BOARD') ? 'bg-navy-900 text-white' : 'text-navy-900 hover:bg-sky-100'}`}
                >
                  Board Member
                </button>
              </div>
            )}
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 p-3 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
