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
import { apiRequest, ApiError, onUnauthorized, setCsrfToken } from '@/lib/api';
import {
  getHomeForSession,
  getLoginForPath,
  getLoginForRoles,
  resolveSessionRedirect,
} from '@/lib/role-routing';
import { getSessionEndPath, type SessionEndReason } from '@/lib/session-end';
import { SELECTED_JOURNAL_STORAGE_KEY } from '@/lib/storage-keys';
import {
  getActiveDevRole,
  getPortalHome,
  getPortalMode,
  isDevAuthDisabledClient,
  isPathAllowedForPortal,
  setDevEditorialRole,
} from '@/lib/portal-mode';
import { useIdleSession } from '@/lib/use-idle-session';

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

/** Used only if the API does not say; the server enforces its own limit either way. */
const FALLBACK_IDLE_MINUTES = 15;

/** The next person on a shared computer must not inherit this user's journal or return address. */
function clearStoredSession(): void {
  sessionStorage.removeItem('xierf_post_login_redirect');
  sessionStorage.removeItem('xierf_login_origin');
  localStorage.removeItem(SELECTED_JOURNAL_STORAGE_KEY);
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthenticatedAdmin | null>(null);
  const [loading, setLoading] = useState(true);
  const logoutTargetRef = useRef<string | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const devBypass = isDevAuthDisabledClient();
  const portalMode = getPortalMode();

  // Remembers who was signed in, so an ended session returns to the right sign-in form.
  const activeRolesRef = useRef<string[] | null>(null);

  const clearSession = useCallback((loginPath: string | null) => {
    logoutTargetRef.current = loginPath;
    activeRolesRef.current = null;
    clearStoredSession();
    setCsrfToken(null);
    setUser(null);
  }, []);

  const refresh = useCallback(async (): Promise<AuthenticatedAdmin | null> => {
    try {
      const res = await apiRequest<{ user: AuthenticatedAdmin; csrfToken: string }>('/auth/me');
      setCsrfToken(res.csrfToken);
      setUser(res.user);
      activeRolesRef.current = res.user.roles;
      logoutTargetRef.current = null;
      return res.user;
    } catch (err) {
      // Only the API can end a session; a dropped connection must not throw away unsaved work.
      const activeRoles = activeRolesRef.current;
      if (activeRoles && err instanceof ApiError && err.status === 401) {
        clearSession(getSessionEndPath(activeRoles, 'expired'));
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Any 401 re-checks the session: it may have ended, or the user may just have mistyped a step-up password.
  useEffect(() => {
    let checking = false;
    return onUnauthorized(() => {
      if (checking || !activeRolesRef.current) return;
      checking = true;
      void refresh().finally(() => {
        checking = false;
      });
    });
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
      router.replace(getHomeForSession(user.roles, portalMode));
    } else if (user && !isAuthRoute) {
      const target = resolveSessionRedirect({
        pathname,
        tab: new URLSearchParams(window.location.search).get('tab'),
        roles: user.roles,
        mode: portalMode,
        mustChangePassword: user.mustChangePassword,
        requireMfaReenroll: user.requireMfaReenroll,
      });
      if (target) router.replace(target);
    }
  }, [loading, user, pathname, router, devBypass, portalMode]);

  const announceEndRef = useRef<() => void>(() => undefined);

  const endSession = useCallback(
    async (reason?: SessionEndReason) => {
      if (devBypass) {
        router.replace(getPortalHome(portalMode, getActiveDevRole()));
        return;
      }
      const roles = user?.roles ?? [];
      const target =
        roles.length === 0
          ? getLoginForPath(pathname)
          : reason
            ? getSessionEndPath(roles, reason)
            : getLoginForRoles(roles);
      try {
        await apiRequest('/auth/logout', { method: 'POST' });
      } catch {
        // Clear local state regardless of network result; the server drops the session when it goes idle.
      } finally {
        announceEndRef.current();
        clearSession(target);
        router.replace(target);
      }
    },
    [clearSession, pathname, router, user, devBypass, portalMode],
  );
  const logout = useCallback(() => endSession(), [endSession]);

  announceEndRef.current = useIdleSession({
    idleMinutes: user && !devBypass ? user.sessionIdleMinutes ?? FALLBACK_IDLE_MINUTES : null,
    onIdle: () => void endSession('idle'),
    // Typing alone sends no requests, so without this the server could expire a session mid-edit.
    onKeepAlive: () => void refresh(),
    onEndedElsewhere: () => void refresh(),
  });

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
