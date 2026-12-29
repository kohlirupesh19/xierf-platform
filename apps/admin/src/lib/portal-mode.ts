export type PortalMode = 'admin' | 'editorial' | 'reviewer' | 'unified';
export type DevRole = 'SUPER_ADMIN' | 'CHIEF_EDITOR' | 'EDITORIAL_BOARD' | 'REVIEWER';

const EDITORIAL_ROLE_STORAGE_KEY = 'xierf_dev_editorial_role';

export function getPortalMode(): PortalMode {
  const raw = (process.env.NEXT_PUBLIC_PORTAL_MODE || 'unified').toLowerCase();
  if (raw === 'admin' || raw === 'editorial' || raw === 'reviewer') return raw;
  return 'unified';
}

export function isDevAuthDisabledClient(): boolean {
  // Both values are fixed at build time, so a production bundle can never contain a working bypass.
  return process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_DEV_DISABLE_AUTH === 'true';
}

export function getActiveDevRole(): DevRole {
  const mode = getPortalMode();
  if (mode === 'admin') return 'SUPER_ADMIN';
  if (mode === 'reviewer') return 'REVIEWER';
  if (mode === 'editorial') {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(EDITORIAL_ROLE_STORAGE_KEY);
      if (saved === 'CHIEF_EDITOR' || saved === 'EDITORIAL_BOARD') return saved;
    }
    return 'CHIEF_EDITOR';
  }
  return 'SUPER_ADMIN';
}

export function setDevEditorialRole(role: 'CHIEF_EDITOR' | 'EDITORIAL_BOARD'): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(EDITORIAL_ROLE_STORAGE_KEY, role);
  }
}

export function getPortalHome(mode: PortalMode, devRole?: DevRole): string {
  if (mode === 'admin') return '/platform-admin';
  if (mode === 'editorial') return (devRole ?? getActiveDevRole()) === 'EDITORIAL_BOARD' ? '/board' : '/editorial';
  if (mode === 'reviewer') return '/reviewer';
  return '/';
}

export function isPathAllowedForPortal(pathname: string, mode: PortalMode): boolean {
  if (mode === 'unified') return true;
  if (mode === 'admin') {
    return true;
  }
  if (mode === 'editorial') {
    // Keep Editorial portal strictly separate from Super Admin / Platform Admin / Publisher CMS
    if (pathname.startsWith('/platform-admin')) return false;
    if (pathname === '/pages' || pathname === '/blogs' || pathname === '/announcements' || pathname === '/publisher-settings') return false;
    if (pathname === '/administrators' || pathname === '/security' || pathname === '/audit-logs') return false;
    if (pathname === '/reviewer' || pathname.startsWith('/reviewer/')) return false;
    if (pathname === '/author' || pathname.startsWith('/author/')) return false;
    return true;
  }
  if (mode === 'reviewer') {
    return (
      pathname === '/reviewer' ||
      pathname.startsWith('/reviewer/') ||
      pathname.startsWith('/manuscripts/') ||
      pathname === '/account'
    );
  }
  return true;
}

export const PORTAL_URLS = {
  admin: process.env.NEXT_PUBLIC_ADMIN_PORTAL_URL || 'http://localhost:3001',
  editorial: process.env.NEXT_PUBLIC_EDITORIAL_PORTAL_URL || 'http://localhost:3002',
  reviewer: process.env.NEXT_PUBLIC_REVIEWER_PORTAL_URL || 'http://localhost:3003',
};
