/**
 * Single source of truth for role-based home dashboards and login routes.
 * Mirrors backend `getDefaultHomeForRoles()` in apps/api/src/auth/portal.service.ts.
 */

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

export function getLoginForRoles(roles: string[]): string {
  if (roles.includes('SUPER_ADMIN')) return '/platform-admin/login';
  if (roles.includes('CHIEF_EDITOR')) return '/editorial/login';
  if (
    roles.includes('MANAGING_EDITOR') ||
    roles.includes('EDITOR') ||
    roles.includes('EDITORIAL_BOARD')
  ) {
    return '/board/login';
  }
  if (
    roles.includes('PUBLISHER_ADMIN') ||
    roles.includes('JOURNAL_ADMIN') ||
    roles.includes('CONTENT_ADMIN') ||
    roles.includes('CONTENT_EDITOR') ||
    roles.includes('READ_ONLY_AUDITOR')
  ) {
    return '/login';
  }
  if (roles.includes('REVIEWER')) return '/reviewer/login';
  if (roles.includes('AUTHOR')) return '/author/login';
  return '/login';
}

export function getLoginForPath(pathname: string): string {
  if (pathname === '/platform-admin' || pathname.startsWith('/platform-admin/')) {
    return '/platform-admin/login';
  }
  if (pathname === '/editorial' || pathname.startsWith('/editorial/')) {
    return '/editorial/login';
  }
  if (
    pathname === '/board' ||
    pathname.startsWith('/board/') ||
    pathname === '/editor' ||
    pathname.startsWith('/editor/')
  ) {
    return '/board/login';
  }
  if (pathname === '/reviewer' || pathname.startsWith('/reviewer/')) {
    return '/reviewer/login';
  }
  if (pathname === '/author' || pathname.startsWith('/author/')) {
    return '/author/login';
  }
  return '/login';
}

/**
 * Prevents cross-role post-login redirects (e.g., an Author trying to land on /platform-admin).
 */
export function resolveAuthorizedRedirect(roles: string[], requestedPath?: string | null): string {
  const fallback = getHomeForRoles(roles);
  if (!requestedPath || !requestedPath.startsWith('/') || requestedPath.startsWith('//')) {
    return fallback;
  }
  const has = (...allowed: string[]) => allowed.some((r) => roles.includes(r));

  if (requestedPath === '/platform-admin' || requestedPath.startsWith('/platform-admin/')) {
    return has('SUPER_ADMIN') ? requestedPath : fallback;
  }
  if (requestedPath === '/editorial' || requestedPath.startsWith('/editorial/')) {
    return has('SUPER_ADMIN', 'CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD')
      ? requestedPath
      : fallback;
  }
  if (requestedPath === '/board' || requestedPath.startsWith('/board/')) {
    return has('SUPER_ADMIN', 'CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD')
      ? requestedPath
      : fallback;
  }
  if (requestedPath === '/reviewer' || requestedPath.startsWith('/reviewer/')) {
    return has('REVIEWER') ? requestedPath : fallback;
  }
  if (requestedPath === '/author' || requestedPath.startsWith('/author/')) {
    return has('AUTHOR') ? requestedPath : fallback;
  }
  return requestedPath;
}
