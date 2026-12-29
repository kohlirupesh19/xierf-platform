/**
 * Single source of truth for role-based home dashboards and sign-in routes.
 * `getHomeForRoles()` mirrors backend `getDefaultHomeForRoles()` in apps/api/src/auth/portal.service.ts.
 */

import { getPortalHome, isPathAllowedForPortal, type PortalMode } from './portal-mode';
import { toSafeInternalPath } from './safe-path';

export function getHomeForRoles(roles: string[]): string {
  if (roles.includes('SUPER_ADMIN')) return '/platform-admin';
  if (roles.includes('CHIEF_EDITOR')) return '/editorial';
  if (
    roles.includes('MANAGING_EDITOR') ||
    roles.includes('EDITOR') ||
    roles.includes('EDITORIAL_BOARD')
  ) {
    return '/board';
  }
  if (
    roles.includes('PUBLISHER_ADMIN') ||
    roles.includes('JOURNAL_ADMIN') ||
    roles.includes('CONTENT_ADMIN') ||
    roles.includes('CONTENT_EDITOR') ||
    roles.includes('READ_ONLY_AUDITOR')
  ) {
    return '/';
  }
  if (roles.includes('REVIEWER')) return '/reviewer';
  if (roles.includes('AUTHOR')) return '/author';
  return '/';
}

const LOGIN_PATH = '/login';
/** Super Admins have no password and sign in with an emailed code on their own page. */
const SUPER_ADMIN_LOGIN_PATH = '/platform-admin/login';
/** Query parameter of the sign-in page that holds the page to open afterwards. */
export const NEXT_PARAM = 'next';

const LOGIN_ENTRY_ROUTES = new Set([LOGIN_PATH, SUPER_ADMIN_LOGIN_PATH, '/verify-otp']);
const PUBLIC_AUTH_ROUTES = new Set([
  ...LOGIN_ENTRY_ROUTES,
  '/verify-email',
  '/forgot-password',
  '/reset-password',
  '/recover-username',
  '/invitations/accept',
  '/reviewer/register',
  '/author/register',
]);

/** Screens of the sign-in itself, which a signed-in user has no use for. */
export function isLoginEntryRoute(pathname: string): boolean {
  return LOGIN_ENTRY_ROUTES.has(pathname);
}

/** Screens that work without being signed in. */
export function isPublicAuthRoute(pathname: string): boolean {
  return PUBLIC_AUTH_ROUTES.has(pathname);
}

export function getLoginForRoles(roles: string[]): string {
  return roles.includes('SUPER_ADMIN') ? SUPER_ADMIN_LOGIN_PATH : LOGIN_PATH;
}

const pathnameOf = (path: string): string => path.split(/[?#]/)[0];

/** The sign-in page for somebody who asked for `path` (query included), and returns there afterwards. */
export function getLoginForPath(path: string): string {
  const next = toSafeInternalPath(path);
  if (!next) return LOGIN_PATH;
  const pathname = pathnameOf(next);
  if (isWithin(pathname, '/platform-admin')) return SUPER_ADMIN_LOGIN_PATH;
  if (pathname === '/' || isPublicAuthRoute(pathname)) return LOGIN_PATH;
  return `${LOGIN_PATH}?${NEXT_PARAM}=${encodeURIComponent(next)}`;
}

const EDITORIAL_ROLES = ['CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD'];
const STAFF_ROLES = [
  'SUPER_ADMIN',
  ...EDITORIAL_ROLES,
  'PUBLISHER_ADMIN',
  'JOURNAL_ADMIN',
  'CONTENT_ADMIN',
  'CONTENT_EDITOR',
  'READ_ONLY_AUDITOR',
];

interface RouteRule {
  prefix: string;
  roles: readonly string[];
}

/** First match wins, so narrower prefixes come before the sections that contain them. */
const ROUTE_RULES: readonly RouteRule[] = [
  { prefix: '/platform-admin', roles: ['SUPER_ADMIN'] },
  { prefix: '/administrators', roles: ['SUPER_ADMIN'] },
  { prefix: '/security', roles: ['SUPER_ADMIN'] },
  { prefix: '/pages', roles: ['SUPER_ADMIN'] },
  { prefix: '/blogs', roles: ['SUPER_ADMIN'] },
  { prefix: '/publisher-settings', roles: ['SUPER_ADMIN'] },
  // Journal administrators follow review links from the volume, issue and article lists.
  { prefix: '/editorial/reviews', roles: ['SUPER_ADMIN', ...EDITORIAL_ROLES, 'PUBLISHER_ADMIN', 'JOURNAL_ADMIN'] },
  { prefix: '/editorial', roles: ['SUPER_ADMIN', ...EDITORIAL_ROLES] },
  { prefix: '/editor', roles: ['SUPER_ADMIN', ...EDITORIAL_ROLES] },
  { prefix: '/board', roles: ['SUPER_ADMIN', ...EDITORIAL_ROLES] },
  { prefix: '/reviewer', roles: ['REVIEWER'] },
  { prefix: '/author', roles: ['AUTHOR'] },
  { prefix: '/manuscripts', roles: ['SUPER_ADMIN', ...EDITORIAL_ROLES, 'PUBLISHER_ADMIN', 'JOURNAL_ADMIN', 'AUTHOR'] },
];

const isWithin = (pathname: string, prefix: string): boolean =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

/**
 * Whether a signed-in user with `roles` may open `pathname`. This only keeps people out of screens that
 * would fail anyway: the API checks every request itself.
 */
export function isPathAllowedForRoles(pathname: string, roles: readonly string[]): boolean {
  if (isWithin(pathname, '/account')) return true;
  const allowed = ROUTE_RULES.find((rule) => isWithin(pathname, rule.prefix))?.roles ?? STAFF_ROLES;
  return allowed.some((role) => roles.includes(role));
}

/**
 * Where to go after sign-in: the requested page when it is internal, open to one of the user's roles and part of
 * this portal build, and otherwise the user's own start screen.
 */
export function resolveAuthorizedRedirect(
  roles: string[],
  requestedPath?: string | null,
  mode: PortalMode = 'unified',
): string {
  const path = toSafeInternalPath(requestedPath);
  if (!path) return getHomeForSession(roles, mode);
  const pathname = pathnameOf(path);
  const isOpen =
    !isPublicAuthRoute(pathname) && isPathAllowedForPortal(pathname, mode) && isPathAllowedForRoles(pathname, roles);
  return isOpen ? path : getHomeForSession(roles, mode);
}

/** The start screen for a user inside a portal build: always a screen that portal and the user's roles both allow. */
export function getHomeForSession(roles: string[], mode: PortalMode): string {
  const devRole = roles.includes('CHIEF_EDITOR') || roles.includes('SUPER_ADMIN') ? 'CHIEF_EDITOR' : 'EDITORIAL_BOARD';
  const candidates = [getHomeForRoles(roles), getPortalHome(mode, devRole)];
  return (
    candidates.find((path) => isPathAllowedForPortal(path, mode) && isPathAllowedForRoles(path, roles)) ?? '/account'
  );
}

export interface SessionGuardInput {
  pathname: string;
  tab: string | null;
  roles: string[];
  mode: PortalMode;
  mustChangePassword?: boolean;
  requireMfaReenroll?: boolean;
}

/** Where a signed-in user must be sent instead of the current screen, or `null` to stay. */
export function resolveSessionRedirect(input: SessionGuardInput): string | null {
  const { pathname, tab, roles, mode } = input;
  const requiredTab = input.mustChangePassword ? 'password' : input.requireMfaReenroll ? 'mfa' : null;
  if (requiredTab) {
    return pathname === '/account' && tab === requiredTab ? null : `/account?tab=${requiredTab}`;
  }
  if (isPathAllowedForPortal(pathname, mode) && isPathAllowedForRoles(pathname, roles)) return null;
  return getHomeForSession(roles, mode);
}
