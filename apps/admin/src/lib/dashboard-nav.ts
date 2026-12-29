import {
  BarChart3,
  Bell,
  BookCopy,
  BookOpen,
  Building2,
  CalendarClock,
  ClipboardCheck,
  FileText,
  FolderOpen,
  Layers,
  LayoutDashboard,
  Megaphone,
  Newspaper,
  Scale,
  ScrollText,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserCog,
  Users,
} from 'lucide-react';
import { PERMISSIONS, type PermissionCode } from '@ijfma/shared-types';
import { getEditorialTabs, type EditorialPerson, type EditorialTab } from './editorial-tabs';
import { isPathAllowedForPortal, type PortalMode } from './portal-mode';
import { EDITORIAL_ROLES, isPathAllowedForRoles } from './role-routing';

export interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  exact?: boolean;
}

export interface NavSection {
  key: string;
  heading: string;
  items: NavItem[];
}

const ACCOUNT: NavSection = {
  key: 'acc',
  heading: 'Account',
  items: [{ label: 'My Account', href: '/account', icon: Settings }],
};

/** Simple, plain-word sidebar (easy for anyone to use). */
function superAdminMenu(): NavSection[] {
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
        { label: 'Website Home', href: '/platform-admin/website', icon: Layers },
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

const JOURNAL_TABS: Array<[tab: EditorialTab, label: string, icon: NavItem['icon']]> = [
  ['my-work', 'My Tasks & Papers', ClipboardCheck],
  ['feedback', 'Change Requests', Bell],
  ['pages', 'Pages', ScrollText],
  ['navigation', 'Menu', Layers],
  ['profile', 'Journal Info', Building2],
];
const TEAM_TABS: typeof JOURNAL_TABS = [
  ['tasks', 'Tasks', ClipboardCheck],
  ['manuscripts', 'Papers', FileText],
  ['board', 'Team', Users],
  ['reviewers', 'Reviewers', UserCheck],
  ['analytics', 'Stats', BarChart3],
];
const PUBLISHING: Array<[permission: PermissionCode, item: NavItem]> = [
  [PERMISSIONS.VOLUMES_MANAGE, { label: 'Volumes', href: '/volumes', icon: BookCopy }],
  [PERMISSIONS.ISSUES_MANAGE, { label: 'Issues', href: '/issues', icon: BookOpen }],
  [PERMISSIONS.ARTICLES_MANAGE, { label: 'Articles', href: '/articles', icon: FileText }],
  [PERMISSIONS.SPECIAL_ISSUES_MANAGE, { label: 'Special Issues', href: '/special-issues', icon: Sparkles }],
  [PERMISSIONS.CALLS_MANAGE, { label: 'Calls for Papers', href: '/calls-for-papers', icon: CalendarClock }],
  [PERMISSIONS.MEDIA_MANAGE, { label: 'Files & Images', href: '/media', icon: FolderOpen }],
];

/** One menu for every editorial role. It covers all journals of the person; the page picks one where the tab works. */
function editorialMenu(user: EditorialPerson, hasPermission: (code: PermissionCode) => boolean): NavSection[] {
  const open = getEditorialTabs(user);
  const toItems = (tabs: typeof JOURNAL_TABS): NavItem[] =>
    tabs.filter(([tab]) => open.includes(tab)).map(([tab, label, icon]) => ({ label, href: `/editorial?tab=${tab}`, icon }));
  // The bare address opens the papers of a Chief Editor. Other roles start on their own work, listed below it.
  const showsHome = open.length === 0 || open.includes('manuscripts');
  const home: NavItem[] = showsHome ? [{ label: 'Home', href: '/editorial', icon: Scale, exact: true }] : [];
  return [
    { key: 'ce-journal', heading: 'My Journal', items: [...home, ...toItems(JOURNAL_TABS)] },
    { key: 'ce-work', heading: 'Work & Team', items: toItems(TEAM_TABS) },
    {
      key: 'ce-books',
      heading: 'Publishing',
      items: PUBLISHING.filter(([permission]) => hasPermission(permission)).map(([, item]) => item),
    },
  ];
}

/** The sidebar for a signed-in user. Every item leads to a page this person can open in this portal. */
export function buildNavForUser(
  user: EditorialPerson,
  hasPermission: (code: PermissionCode) => boolean,
  mode: PortalMode,
): NavSection[] {
  const { roles } = user;
  const isSuperAdmin = roles.includes('SUPER_ADMIN');
  // The editorial portal has none of the platform pages, so Super Admins get the editorial menu there.
  const sections: NavSection[] =
    isSuperAdmin && mode !== 'editorial'
      ? superAdminMenu()
      : [
          ...(isSuperAdmin || roles.some((role) => EDITORIAL_ROLES.includes(role)) ? editorialMenu(user, hasPermission) : []),
          { key: 'rev', heading: 'My Reviews', items: [{ label: 'Papers to Review', href: '/reviewer', icon: ClipboardCheck }] },
          { key: 'auth', heading: 'My Papers', items: [{ label: 'My Submissions', href: '/author', icon: FileText }] },
          ACCOUNT,
        ];
  const canOpen = ({ href }: NavItem): boolean => {
    const pathname = href.split('?')[0];
    return isPathAllowedForPortal(pathname, mode) && isPathAllowedForRoles(pathname, roles);
  };
  return sections
    .map((section) => ({ ...section, items: section.items.filter(canOpen) }))
    .filter((section) => section.items.length > 0);
}

/** Whether a menu item is the page that is open now. `search` is the query of the address. */
export function isNavItemActive(item: NavItem, pathname: string, search: string): boolean {
  const [clean, queryPart] = item.href.split('?');
  if (queryPart) {
    if (pathname !== clean) return false;
    const expected = new URLSearchParams(queryPart);
    const actual = new URLSearchParams(search);
    for (const [k, v] of expected.entries()) {
      if (actual.get(k) !== v) return false;
    }
    return true;
  }
  if (item.exact) {
    return pathname === clean && (!search || search === '?');
  }
  if (pathname === clean) {
    // Do not also highlight parent link when a specific query-tab sibling is active
    if (clean === '/platform-admin/reviews' && /status=|overdue=|priority=|resourceType=/.test(search)) {
      return false;
    }
    if (clean === '/editorial' && /tab=/.test(search)) {
      return false;
    }
    return true;
  }
  return pathname.startsWith(`${clean}/`);
}
