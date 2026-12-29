import type { AuthConfigResponse, AuthSessionResponse, AuthUser } from '@bianchi-finance/shared';
import { useCallback, useEffect, useState } from 'react';
import { AppShell, type AppRoutePath } from './components/AppShell';
import { AccountsPage } from './pages/AccountsPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { CreditCardsPage } from './pages/CreditCardsPage';
import { DashboardPage } from './pages/DashboardPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { HealthStatusPage } from './pages/HealthStatusPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { SettingsPage } from './pages/SettingsPage';
import { SharedTransactionsPage } from './pages/SharedTransactionsPage';
import { SupportPage } from './pages/SupportPage';
import { TransactionsPage } from './pages/TransactionsPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { fetchAuthConfig, fetchCurrentUser, logoutSession } from './services/authClient';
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

const PUBLIC_PATHS = new Set([
  '/health',
  '/login',
  '/register',
  '/verify-email',
  '/forgot-password',
  '/reset-password',
]);

function normalizePath(pathname: string): string {
  if (PUBLIC_PATHS.has(pathname) || AUTH_PATHS.has(pathname as AppRoutePath)) {
    return pathname;
  }
  return '/';
}

function readTokenQueryParam(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get('token') ?? '';
}

export function App() {
  const [path, setPath] = useState<string>(() => normalizePath(window.location.pathname));
  const [queryToken, setQueryToken] = useState<string>(() => readTokenQueryParam());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfigResponse>({
    registrationEnabled: true,
    emailDeliveryConfigured: true,
  });
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  const navigate = useCallback((nextPath: string) => {
    const normalized = normalizePath(nextPath);
    if (window.location.pathname !== normalized || window.location.search !== '') {
      window.history.pushState({}, '', normalized);
    }
    setQueryToken('');
    setPath(normalized);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPath(normalizePath(window.location.pathname));
      setQueryToken(readTokenQueryParam());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([fetchCurrentUser().catch(() => null), fetchAuthConfig().catch(() => null)])
      .then(([currentUser, config]) => {
        if (!active) return;
        setUser(currentUser);
        if (config) {
          setAuthConfig(config);
        }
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

  if (path === '/verify-email') {
    return (
      <VerifyEmailPage
        initialToken={queryToken}
        onNavigateLogin={() => {
          setSessionNotice(null);
          navigate('/login');
        }}
      />
    );
  }

  if (path === '/reset-password') {
    return (
      <ResetPasswordPage
        initialToken={queryToken}
        onNavigateLogin={() => {
          setSessionNotice(null);
          navigate('/login');
        }}
      />
    );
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
        registrationEnabled={authConfig.registrationEnabled}
        onNavigateLogin={() => {
          setSessionNotice(null);
          navigate('/login');
        }}
      />
    );
  }

  if (path === '/forgot-password') {
    return (
      <ForgotPasswordPage
        emailDeliveryConfigured={authConfig.emailDeliveryConfigured}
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
      registrationEnabled={authConfig.registrationEnabled}
      emailDeliveryConfigured={authConfig.emailDeliveryConfigured}
      onSuccess={handleAuthSuccess}
      onNavigateRegister={() => {
        setSessionNotice(null);
        navigate('/register');
      }}
      onNavigateForgotPassword={() => {
        setSessionNotice(null);
        navigate('/forgot-password');
      }}
    />
  );
}
