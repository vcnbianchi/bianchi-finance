import type { AuthConfigResponse, AuthSessionResponse, AuthUser } from '@bianchi-finance/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  clearMemoryCsrfToken,
  onSessionExpired,
  queryKeys,
  resolveApiErrorMessage,
  setMemoryCsrfToken,
} from '../../../shared/api/index.js';
import { fetchAuthConfig, fetchCurrentUser, logoutSession } from '../api/authApi.js';

const DEFAULT_AUTH_CONFIG: AuthConfigResponse = {
  registrationEnabled: true,
  emailDeliveryConfigured: true,
};

const SESSION_EXPIRED_FALLBACK_NOTICE = 'Sua sessão expirou. Entre novamente para continuar.';

export interface AuthSessionContextValue {
  user: AuthUser | null;
  authConfig: AuthConfigResponse;
  isCheckingSession: boolean;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  setAuthenticatedSession: (session: AuthSessionResponse) => void;
  updateCurrentUser: (user: AuthUser) => void;
  logout: () => Promise<void>;
  clearSessionAfterDeletion: () => void;
}

const AuthSessionContext = createContext<AuthSessionContextValue | null>(null);

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const hadAuthenticatedUserRef = useRef(false);

  const meQuery = useQuery({
    queryKey: queryKeys.auth.me(),
    queryFn: ({ signal }) => fetchCurrentUser(signal),
    retry: false,
    staleTime: 60_000,
  });

  const configQuery = useQuery({
    queryKey: queryKeys.auth.config(),
    queryFn: ({ signal }) => fetchAuthConfig(signal),
    retry: false,
    staleTime: 5 * 60_000,
  });

  /**
   * Purges all cached financial queries and mutation payloads from memory (ADR-0014 / docs/SECURITY.md),
   * while preserving active auth query observers so transitions to/from /login remain reactive.
   */
  const clearSensitiveCache = useCallback(() => {
    void queryClient.cancelQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
    queryClient.getMutationCache().clear();
  }, [queryClient]);

  const clearSessionState = useCallback(
    (notice: string | null) => {
      hadAuthenticatedUserRef.current = false;
      clearMemoryCsrfToken();
      clearSensitiveCache();
      queryClient.setQueryData(queryKeys.auth.me(), null);
      setSessionNotice(notice);
    },
    [clearSensitiveCache, queryClient],
  );

  useEffect(() => {
    return onSessionExpired((error) => {
      clearSessionState(resolveApiErrorMessage(error, SESSION_EXPIRED_FALLBACK_NOTICE));
    });
  }, [clearSessionState]);

  // Detect background session expiration when `/auth/me` refetches (e.g. window focus or logout in another tab).
  useEffect(() => {
    const currentUser = meQuery.data ?? null;
    if (currentUser) {
      hadAuthenticatedUserRef.current = true;
      return;
    }
    if (!meQuery.isPending && hadAuthenticatedUserRef.current) {
      clearSessionState(SESSION_EXPIRED_FALLBACK_NOTICE);
    }
  }, [meQuery.data, meQuery.isPending, clearSessionState]);

  const setAuthenticatedSession = useCallback(
    (session: AuthSessionResponse) => {
      hadAuthenticatedUserRef.current = true;
      setMemoryCsrfToken(session.csrfToken);
      setSessionNotice(null);
      clearSensitiveCache();
      queryClient.setQueryData(queryKeys.auth.me(), session.user);
    },
    [clearSensitiveCache, queryClient],
  );

  const updateCurrentUser = useCallback(
    (nextUser: AuthUser) => {
      queryClient.setQueryData(queryKeys.auth.me(), nextUser);
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    try {
      await logoutSession();
    } catch {
      // Clear local session state even if network request fails.
    } finally {
      clearSessionState(null);
    }
  }, [clearSessionState]);

  const clearSessionAfterDeletion = useCallback(() => {
    clearSessionState(null);
  }, [clearSessionState]);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null);
  }, []);

  const value = useMemo<AuthSessionContextValue>(
    () => ({
      user: meQuery.data ?? null,
      authConfig: configQuery.data ?? DEFAULT_AUTH_CONFIG,
      isCheckingSession: meQuery.isPending,
      sessionNotice,
      clearSessionNotice,
      setAuthenticatedSession,
      updateCurrentUser,
      logout,
      clearSessionAfterDeletion,
    }),
    [
      meQuery.data,
      meQuery.isPending,
      configQuery.data,
      sessionNotice,
      clearSessionNotice,
      setAuthenticatedSession,
      updateCurrentUser,
      logout,
      clearSessionAfterDeletion,
    ],
  );

  return <AuthSessionContext.Provider value={value}>{children}</AuthSessionContext.Provider>;
}

export function useAuthSession(): AuthSessionContextValue {
  const ctx = useContext(AuthSessionContext);
  if (!ctx) {
    throw new Error('useAuthSession must be used inside AuthSessionProvider');
  }
  return ctx;
}

export function useOptionalAuthUser(): AuthUser | null {
  const ctx = useContext(AuthSessionContext);
  return ctx?.user ?? null;
}
