'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { AuthenticatedAdmin, PermissionCode } from '@ijfma/shared-types';
import { apiRequest, setCsrfToken } from '@/lib/api';
import { getHomeForRoles, getLoginForPath, getLoginForRoles } from '@/lib/role-routing';
import {
  getActiveDevRole,
  getPortalHome,
  getPortalMode,
  isDevAuthDisabledClient,
  isPathAllowedForPortal,
  setDevEditorialRole,
} from '@/lib/portal-mode';

interface AuthContextValue {
  user: AuthenticatedAdmin | null;
  loading: boolean;
  refresh: () => Promise<AuthenticatedAdmin | null>;
  logout: () => Promise<void>;
  switchDevEditorialRole?: (role: 'CHIEF_EDITOR' | 'EDITORIAL_BOARD') => Promise<void>;
  hasPermission: (code: PermissionCode) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const PUBLIC_AUTH_ROUTES = new Set([
  '/login',
  '/verify-otp',
  '/verify-email',
  '/forgot-password',
  '/reset-password',
  '/recover-username',
  '/invitations/accept',
  '/platform-admin/login',
  '/editorial/login',
  '/editor/login',
  '/board/login',
  '/reviewer/login',
  '/reviewer/register',
  '/author/login',
  '/author/register',
]);

const LOGIN_ENTRY_ROUTES = new Set([
  '/login',
  '/verify-otp',
  '/platform-admin/login',
  '/editorial/login',
  '/board/login',
  '/reviewer/login',
  '/author/login',
]);

const IDLE_TIMEOUT_MS = 15 * 60 * 1000;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthenticatedAdmin | null>(null);
  const [loading, setLoading] = useState(true);
  const logoutTargetRef = useRef<string | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const devBypass = isDevAuthDisabledClient();
  const portalMode = getPortalMode();

  const refresh = useCallback(async (): Promise<AuthenticatedAdmin | null> => {
    try {
      const res = await apiRequest<{ user: AuthenticatedAdmin; csrfToken: string }>('/auth/me');
      setCsrfToken(res.csrfToken);
      setUser(res.user);
      logoutTargetRef.current = null;
      return res.user;
    } catch {
      setCsrfToken(null);
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (loading) return;

    if (devBypass) {
      const home = getPortalHome(portalMode, getActiveDevRole());
      if (LOGIN_ENTRY_ROUTES.has(pathname)) {
        router.replace(home);
        return;
      }
      if (portalMode !== 'unified') {
        if (pathname === '/' && portalMode === 'admin') {
          router.replace('/platform-admin');
          return;
        }
        if (pathname === '/' && (portalMode === 'editorial' || portalMode === 'reviewer')) {
          router.replace(home);
          return;
        }
        if (!isPathAllowedForPortal(pathname, portalMode)) {
          router.replace(home);
          return;
        }
      }
      return;
    }

    const isAuthRoute = PUBLIC_AUTH_ROUTES.has(pathname);
    if (!user && !isAuthRoute) {
      const target = logoutTargetRef.current || getLoginForPath(pathname);
      logoutTargetRef.current = null;
      router.replace(target);
    } else if (user && LOGIN_ENTRY_ROUTES.has(pathname)) {
      router.replace(getHomeForRoles(user.roles));
    }
  }, [loading, user, pathname, router, devBypass, portalMode]);

  const logout = useCallback(async () => {
    if (devBypass) {
      router.replace(getPortalHome(portalMode, getActiveDevRole()));
      return;
    }
    const targetLogin =
      user && user.roles.length > 0
        ? getLoginForRoles(user.roles)
        : getLoginForPath(pathname);
    logoutTargetRef.current = targetLogin;
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Clear local state regardless of network result
    } finally {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('xierf_post_login_redirect');
        sessionStorage.removeItem('xierf_login_origin');
      }
      setCsrfToken(null);
      setUser(null);
      router.replace(targetLogin);
    }
  }, [pathname, router, user, devBypass, portalMode]);

  const switchDevEditorialRole = useCallback(
    async (role: 'CHIEF_EDITOR' | 'EDITORIAL_BOARD') => {
      if (!devBypass || portalMode !== 'editorial') return;
      setDevEditorialRole(role);
      await refresh();
      router.replace(role === 'EDITORIAL_BOARD' ? '/board' : '/editorial');
    },
    [devBypass, portalMode, refresh, router],
  );

  const hasPermission = useCallback(
    (code: PermissionCode) => {
      if (!user) return false;
      if (user.roles.includes('SUPER_ADMIN')) return true;
      return user.permissions.includes(code);
    },
    [user],
  );

  // Client-side inactivity logout mirrors server-side idle timeout enforcement
  useEffect(() => {
    if (!user || devBypass) return;
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void logout();
      }, IDLE_TIMEOUT_MS);
    };
    const events: Array<keyof WindowEventMap> = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, reset));
    };
  }, [user, logout, devBypass]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        refresh,
        logout,
        switchDevEditorialRole: devBypass && portalMode === 'editorial' ? switchDevEditorialRole : undefined,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
