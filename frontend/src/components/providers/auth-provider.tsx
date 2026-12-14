'use client';

import * as React from 'react';
import { ApiError, apiFetch } from '@/lib/api-client';
import type { AuthenticatedUser, LoginInput, ThemePreference } from '@/types/auth';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous' | 'error';

const PUBLIC_AUTH_ROUTES = ['/login', '/forgot-password', '/reset-password'] as const;

function isPublicAuthPath(pathname: string): boolean {
  return PUBLIC_AUTH_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );
}

interface AuthContextValue {
  user: AuthenticatedUser | null;
  status: AuthStatus;
  bootstrapError: unknown;
  login: (input: LoginInput) => Promise<AuthenticatedUser>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<{ revoked: number }>;
  refreshUser: () => Promise<AuthenticatedUser | null>;
  updateTheme: (theme: ThemePreference) => Promise<void>;
  retryBootstrap: () => void;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [user, setUser] = React.useState<AuthenticatedUser | null>(null);
  const [status, setStatus] = React.useState<AuthStatus>('loading');
  const [bootstrapError, setBootstrapError] = React.useState<unknown>(null);
  const [bootstrapAttempt, setBootstrapAttempt] = React.useState(0);
  const mountedRef = React.useRef(true);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshUser = React.useCallback(async (): Promise<AuthenticatedUser | null> => {
    try {
      const current = await apiFetch<AuthenticatedUser>('/auth/me');
      if (mountedRef.current) {
        setUser(current);
        setStatus('authenticated');
        setBootstrapError(null);
      }
      return current;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        if (mountedRef.current) {
          setUser(null);
          setStatus('anonymous');
        }
        return null;
      }
      if (mountedRef.current) {
        setUser(null);
        setStatus('error');
        setBootstrapError(error);
      }
      return null;
    }
  }, []);

  React.useEffect(() => {
    // En las pantallas públicas de autenticación no hay sesión que verificar:
    // evitamos llamar a /auth/me (y su intento de refresh) para no generar
    // 401 repetidos en la consola ni en el log del backend.
    if (isPublicAuthPath(window.location.pathname)) {
      setStatus((current) => (current === 'loading' ? 'anonymous' : current));
      return;
    }

    let cancelled = false;
    setStatus('loading');
    apiFetch<AuthenticatedUser>('/auth/me')
      .then((current) => {
        if (cancelled) return;
        setUser(current);
        setStatus('authenticated');
        setBootstrapError(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) {
          setUser(null);
          setStatus('anonymous');
          return;
        }
        setUser(null);
        setStatus('error');
        setBootstrapError(error);
      });
    return () => {
      cancelled = true;
    };
  }, [bootstrapAttempt]);

  const login = React.useCallback(async (input: LoginInput): Promise<AuthenticatedUser> => {
    const result = await apiFetch<{ user: AuthenticatedUser }>('/auth/login', {
      method: 'POST',
      body: input,
      skipAuthRefresh: true,
    });
    setUser(result.user);
    setStatus('authenticated');
    setBootstrapError(null);
    return result.user;
  }, []);

  const logout = React.useCallback(async (): Promise<void> => {
    try {
      // Permitimos que apiFetch renueve el access token si ya expiró.
      // Así el backend puede revocar la sesión y limpiar las cookies.
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch (error) {
      // Si la sesión ya era inválida, el logout local debe completarse igual.
      if (!(error instanceof ApiError && error.status === 401)) {
        throw error;
      }
    } finally {
      setUser(null);
      setStatus('anonymous');
    }
  }, []);

  const logoutAll = React.useCallback(async (): Promise<{ revoked: number }> => {
    try {
      const result = await apiFetch<{ revoked: number }>('/auth/logout-all', {
        method: 'POST',
      });
      setUser(null);
      setStatus('anonymous');
      return result;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        setStatus('anonymous');
        return { revoked: 0 };
      }
      throw error;
    }
  }, []);

  const updateTheme = React.useCallback(async (theme: ThemePreference): Promise<void> => {
    await apiFetch('/auth/me/theme', { method: 'PATCH', body: { theme } });
    setUser((current) => (current ? { ...current, themePreference: theme } : current));
  }, []);

  const retryBootstrap = React.useCallback((): void => {
    setBootstrapAttempt((attempt) => attempt + 1);
  }, []);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      bootstrapError,
      login,
      logout,
      logoutAll,
      refreshUser,
      updateTheme,
      retryBootstrap,
    }),
    [user, status, bootstrapError, login, logout, logoutAll, refreshUser, updateTheme, retryBootstrap],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = React.useContext(AuthContext);
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return context;
}
