import type { AuthSessionResponse, AuthUser } from '@bianchi-finance/shared';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type AppRoutePath } from './components/AppShell';
import { AccountsPage } from './pages/AccountsPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { CreditCardsPage } from './pages/CreditCardsPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { HealthStatusPage } from './pages/HealthStatusPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { SettingsPage } from './pages/SettingsPage';
import { SharedTransactionsPage } from './pages/SharedTransactionsPage';
import { SupportPage } from './pages/SupportPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { fetchCurrentUser, logoutSession } from './services/authClient';
import { onSessionExpired, resolveApiErrorMessage } from './services/httpClient';

const AUTH_PATHS = new Set<AppRoutePath>([
  '/',
  '/transactions',
  '/shared',
  '/accounts',
  '/credit-cards',
  '/categories',
  '/documents',
  '/support',
  '/settings',
]);

function normalizePath(pathname: string): string {
  if (
    pathname === '/health' ||
    pathname === '/login' ||
    pathname === '/register' ||
    AUTH_PATHS.has(pathname as AppRoutePath)
  ) {
    return pathname;
  }
  return '/';
}

export function App() {
  const [path, setPath] = useState<string>(() => normalizePath(window.location.pathname));
  const [user, setUser] = useState<AuthUser | null>(null);
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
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

  useEffect(() => {
    return onSessionExpired((error) => {
      setUser(null);
      setCsrfToken(null);
      setSessionNotice(resolveApiErrorMessage(error, 'Sua sessão expirou. Entre novamente para continuar.'));
      navigate('/login');
    });
  }, [navigate]);

  const handleAuthSuccess = useCallback(
    (session: AuthSessionResponse) => {
      setSessionNotice(null);
      setUser(session.user);
      setCsrfToken(session.csrfToken);
      navigate('/');
    },
    [navigate],
  );

  const handleLogout = useCallback(async () => {
    try {
      await logoutSession(csrfToken);
    } catch {
      // Clear local session state even if the network request fails.
    } finally {
      setSessionNotice(null);
      setUser(null);
      setCsrfToken(null);
      navigate('/login');
    }
  }, [csrfToken, navigate]);

  if (path === '/health') {
    return <HealthStatusPage />;
  }

  if (isCheckingSession) {
    return null;
  }

  if (user) {
    const activeRoute: AppRoutePath = AUTH_PATHS.has(path as AppRoutePath) ? (path as AppRoutePath) : '/';

    let pageContent: JSX.Element;
    switch (activeRoute) {
      case '/transactions':
        pageContent = <TransactionsPage csrfToken={csrfToken} />;
        break;
      case '/shared':
        pageContent = <SharedTransactionsPage csrfToken={csrfToken} />;
        break;
      case '/accounts':
        pageContent = <AccountsPage csrfToken={csrfToken} />;
        break;
      case '/credit-cards':
        pageContent = <CreditCardsPage csrfToken={csrfToken} />;
        break;
      case '/categories':
        pageContent = <CategoriesPage csrfToken={csrfToken} />;
        break;
      case '/documents':
        pageContent = <DocumentsPage csrfToken={csrfToken} />;
        break;
      case '/support':
        pageContent = <SupportPage onNavigate={navigate} />;
        break;
      case '/settings':
        pageContent = (
          <SettingsPage
            user={user}
            csrfToken={csrfToken}
            onAccountDeleted={() => {
              setUser(null);
              setCsrfToken(null);
              navigate('/login');
            }}
          />
        );
        break;
      default:
        pageContent = <DashboardPage user={user} onNavigate={navigate} />;
        break;
    }

    return (
      <AppShell user={user} currentPath={activeRoute} onNavigate={navigate} onLogout={handleLogout}>
        {pageContent}
      </AppShell>
    );
  }

  if (path === '/register') {
    return (
      <RegisterPage
        onSuccess={handleAuthSuccess}
        onNavigateLogin={() => {
          setSessionNotice(null);
          navigate('/login');
        }}
      />
    );
  }

  return (
    <LoginPage
      sessionNotice={sessionNotice}
      onSuccess={handleAuthSuccess}
      onNavigateRegister={() => {
        setSessionNotice(null);
        navigate('/register');
      }}
    />
  );
}
