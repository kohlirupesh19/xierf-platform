'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { AuthenticatedAdmin, PermissionCode } from '@ijfma/shared-types';
import { apiRequest, setCsrfToken } from '@/lib/api';

interface AuthContextValue {
  user: AuthenticatedAdmin | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (code: PermissionCode) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const PUBLIC_AUTH_ROUTES = new Set(['/login', '/forgot-password', '/reset-password']);
const IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes of inactivity triggers auto-logout

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthenticatedAdmin | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  const refresh = useCallback(async () => {
    try {
      const res = await apiRequest<{ user: AuthenticatedAdmin; csrfToken: string }>('/auth/me');
      setCsrfToken(res.csrfToken);
      setUser(res.user);
    } catch {
      setCsrfToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (loading) return;
    const isAuthRoute = PUBLIC_AUTH_ROUTES.has(pathname);
    if (!user && !isAuthRoute) {
      router.replace('/login');
    } else if (user && pathname === '/login') {
      router.replace('/');
    }
  }, [loading, user, pathname, router]);

  const logout = useCallback(async () => {
    let endSessionUrl: string | null = null;
    try {
      const res = await apiRequest<{ endSessionUrl?: string | null }>('/auth/oidc/logout', {
        method: 'POST',
      });
      endSessionUrl = res?.endSessionUrl ?? null;
    } catch {
      try {
        await apiRequest('/auth/logout', { method: 'POST' });
      } catch {
        // Clear local state regardless
      }
    } finally {
      setCsrfToken(null);
      setUser(null);
      if (endSessionUrl && typeof window !== 'undefined') {
        window.location.assign(endSessionUrl);
      } else {
        router.replace('/login');
      }
    }
  }, [router]);

  const hasPermission = useCallback(
    (code: PermissionCode) => {
      if (!user) return false;
      if (user.roles.includes('SUPER_ADMIN')) return true;
      return user.permissions.includes(code);
    },
    [user],
  );

  // Auto-logout after 15 minutes of inactivity while the dashboard is open
  useEffect(() => {
    if (!user) return;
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
  }, [user, logout]);

  return (
    <AuthContext.Provider value={{ user, loading, refresh, logout, hasPermission }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
