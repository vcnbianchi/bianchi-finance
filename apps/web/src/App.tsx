import type { AuthSessionResponse, AuthUser } from '@bianchi-finance/shared';
import { useCallback, useEffect, useState } from 'react';
import { AuthenticatedHomePage } from './pages/AuthenticatedHomePage';
import { HealthStatusPage } from './pages/HealthStatusPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { fetchCurrentUser, logoutSession } from './services/authClient';

function normalizePath(pathname: string): string {
  if (pathname === '/health' || pathname === '/login' || pathname === '/register') {
    return pathname;
  }
  return '/';
}

export function App() {
  const [path, setPath] = useState<string>(() => normalizePath(window.location.pathname));
  const [user, setUser] = useState<AuthUser | null>(null);
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  const navigate = useCallback((nextPath: string) => {
    const normalized = normalizePath(nextPath);
    if (window.location.pathname !== normalized) {
      window.history.pushState({}, '', normalized);
    }
    setPath(normalized);
  }, []);

  useEffect(() => {
    const onPopState = () => setPath(normalizePath(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    let active = true;
    fetchCurrentUser()
      .then((currentUser) => {
        if (!active) return;
        setUser(currentUser);
      })
      .catch(() => {
        if (!active) return;
        setUser(null);
      })
      .finally(() => {
        if (!active) return;
        setIsCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleAuthSuccess = useCallback(
    (session: AuthSessionResponse) => {
      setUser(session.user);
      setCsrfToken(session.csrfToken);
      navigate('/');
    },
    [navigate],
  );

  const handleLogout = useCallback(async () => {
    await logoutSession(csrfToken);
    setUser(null);
    setCsrfToken(null);
    navigate('/login');
  }, [csrfToken, navigate]);

  if (path === '/health') {
    return <HealthStatusPage />;
  }

  if (isCheckingSession) {
    return null;
  }

  if (user) {
    return (
      <AuthenticatedHomePage
        user={user}
        onLogout={handleLogout}
        onNavigateHealth={() => navigate('/health')}
      />
    );
  }

  if (path === '/register') {
    return (
      <RegisterPage
        onSuccess={handleAuthSuccess}
        onNavigateLogin={() => navigate('/login')}
      />
    );
  }

  return (
    <LoginPage
      onSuccess={handleAuthSuccess}
      onNavigateRegister={() => navigate('/register')}
    />
  );
}
