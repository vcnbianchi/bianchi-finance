import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuthSession } from '../../features/auth/index.js';
import { LoadingState } from '../../shared/ui/index.js';

interface RedirectState {
  from?: {
    pathname: string;
    search: string;
  };
}

export function RequireAuth() {
  const { user, isCheckingSession } = useAuthSession();
  const location = useLocation();

  if (isCheckingSession) {
    return <LoadingState label="Verificando sessão..." />;
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: { pathname: location.pathname, search: location.search } } satisfies RedirectState}
      />
    );
  }

  return <Outlet />;
}

export function PublicOnly() {
  const { user, isCheckingSession } = useAuthSession();
  const location = useLocation();

  if (isCheckingSession) {
    return <LoadingState label="Verificando sessão..." />;
  }

  if (user) {
    const state = location.state as RedirectState | null;
    const from = state?.from;
    const target =
      from && from.pathname !== '/login' && from.pathname !== '/register' ? `${from.pathname}${from.search}` : '/';
    return <Navigate to={target} replace />;
  }

  return <Outlet />;
}
