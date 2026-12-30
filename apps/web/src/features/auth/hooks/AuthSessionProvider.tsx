import type { AuthConfigResponse, AuthSessionResponse, AuthUser } from '@bianchi-finance/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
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

export interface AuthSessionContextValue {
  user: AuthUser | null;
  authConfig: AuthConfigResponse;
  isCheckingSession: boolean;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  setAuthenticatedSession: (session: AuthSessionResponse) => void;
  logout: () => Promise<void>;
  clearSessionAfterDeletion: () => void;
}

const AuthSessionContext = createContext<AuthSessionContextValue | null>(null);

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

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

  const clearNonAuthQueries = useCallback(() => {
    void queryClient.cancelQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
  }, [queryClient]);

  const clearSessionState = useCallback(
    (notice: string | null) => {
      clearMemoryCsrfToken();
      clearNonAuthQueries();
      queryClient.setQueryData(queryKeys.auth.me(), null);
      setSessionNotice(notice);
    },
    [clearNonAuthQueries, queryClient],
  );

  useEffect(() => {
    return onSessionExpired((error) => {
      clearSessionState(resolveApiErrorMessage(error, 'Sua sessão expirou. Entre novamente para continuar.'));
    });
  }, [clearSessionState]);

  const setAuthenticatedSession = useCallback(
    (session: AuthSessionResponse) => {
      setMemoryCsrfToken(session.csrfToken);
      setSessionNotice(null);
      clearNonAuthQueries();
      queryClient.setQueryData(queryKeys.auth.me(), session.user);
    },
    [clearNonAuthQueries, queryClient],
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
