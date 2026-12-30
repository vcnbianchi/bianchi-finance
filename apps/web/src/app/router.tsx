import { Suspense, lazy } from 'react';
import { createBrowserRouter, useNavigate, useSearchParams, type RouteObject } from 'react-router';
import { useAuthSession } from '../features/auth/index.js';
import { LoadingState, RouteErrorFallback } from '../shared/ui/index.js';
import { AppShell } from './layouts/AppShell.js';
import { NotFoundPage } from './layouts/NotFoundPage.js';
import { PublicOnly, RequireAuth } from './layouts/RouteGuards.js';

// Lazy-loaded route pages (code-splitting per route — ADR-0014).
// Pages still in `src/pages/` are migrated feature-by-feature across Slices 1–5.
const LazyHealthStatusPage = lazy(() =>
  import('../pages/HealthStatusPage.js').then((m) => ({ default: m.HealthStatusPage })),
);
const LazyLoginPage = lazy(() => import('../pages/LoginPage.js').then((m) => ({ default: m.LoginPage })));
const LazyRegisterPage = lazy(() => import('../pages/RegisterPage.js').then((m) => ({ default: m.RegisterPage })));
const LazyForgotPasswordPage = lazy(() =>
  import('../pages/ForgotPasswordPage.js').then((m) => ({ default: m.ForgotPasswordPage })),
);
const LazyResetPasswordPage = lazy(() =>
  import('../pages/ResetPasswordPage.js').then((m) => ({ default: m.ResetPasswordPage })),
);
const LazyVerifyEmailPage = lazy(() =>
  import('../pages/VerifyEmailPage.js').then((m) => ({ default: m.VerifyEmailPage })),
);
const LazyDashboardPage = lazy(() => import('../pages/DashboardPage.js').then((m) => ({ default: m.DashboardPage })));
const LazyTransactionsPage = lazy(() =>
  import('../pages/TransactionsPage.js').then((m) => ({ default: m.TransactionsPage })),
);
const LazySharedTransactionsPage = lazy(() =>
  import('../pages/SharedTransactionsPage.js').then((m) => ({ default: m.SharedTransactionsPage })),
);
const LazyAccountsPage = lazy(() => import('../pages/AccountsPage.js').then((m) => ({ default: m.AccountsPage })));
const LazyCreditCardsPage = lazy(() =>
  import('../pages/CreditCardsPage.js').then((m) => ({ default: m.CreditCardsPage })),
);
const LazyCategoriesPage = lazy(() =>
  import('../pages/CategoriesPage.js').then((m) => ({ default: m.CategoriesPage })),
);
const LazyDocumentsPage = lazy(() => import('../pages/DocumentsPage.js').then((m) => ({ default: m.DocumentsPage })));
const LazySupportPage = lazy(() => import('../pages/SupportPage.js').then((m) => ({ default: m.SupportPage })));
const LazySettingsPage = lazy(() => import('../pages/SettingsPage.js').then((m) => ({ default: m.SettingsPage })));

function LoginRoute() {
  const navigate = useNavigate();
  const { authConfig, sessionNotice, clearSessionNotice, setAuthenticatedSession } = useAuthSession();

  return (
    <Suspense fallback={<LoadingState />}>
      <LazyLoginPage
        sessionNotice={sessionNotice}
        registrationEnabled={authConfig.registrationEnabled}
        emailDeliveryConfigured={authConfig.emailDeliveryConfigured}
        onSuccess={(session) => {
          setAuthenticatedSession(session);
        }}
        onNavigateRegister={() => {
          clearSessionNotice();
          navigate('/register');
        }}
        onNavigateForgotPassword={() => {
          clearSessionNotice();
          navigate('/forgot-password');
        }}
      />
    </Suspense>
  );
}

function RegisterRoute() {
  const navigate = useNavigate();
  const { authConfig, clearSessionNotice } = useAuthSession();

  return (
    <Suspense fallback={<LoadingState />}>
      <LazyRegisterPage
        registrationEnabled={authConfig.registrationEnabled}
        onNavigateLogin={() => {
          clearSessionNotice();
          navigate('/login');
        }}
      />
    </Suspense>
  );
}

function ForgotPasswordRoute() {
  const navigate = useNavigate();
  const { authConfig, clearSessionNotice } = useAuthSession();

  return (
    <Suspense fallback={<LoadingState />}>
      <LazyForgotPasswordPage
        emailDeliveryConfigured={authConfig.emailDeliveryConfigured}
        onNavigateLogin={() => {
          clearSessionNotice();
          navigate('/login');
        }}
      />
    </Suspense>
  );
}

function VerifyEmailRoute() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { clearSessionNotice } = useAuthSession();

  return (
    <Suspense fallback={<LoadingState />}>
      <LazyVerifyEmailPage
        initialToken={searchParams.get('token') ?? ''}
        onNavigateLogin={() => {
          clearSessionNotice();
          navigate('/login');
        }}
      />
    </Suspense>
  );
}

function ResetPasswordRoute() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { clearSessionNotice } = useAuthSession();

  return (
    <Suspense fallback={<LoadingState />}>
      <LazyResetPasswordPage
        initialToken={searchParams.get('token') ?? ''}
        onNavigateLogin={() => {
          clearSessionNotice();
          navigate('/login');
        }}
      />
    </Suspense>
  );
}

function DashboardRoute() {
  const navigate = useNavigate();
  const { user } = useAuthSession();
  if (!user) return null;
  return <LazyDashboardPage user={user} onNavigate={(path) => navigate(path)} />;
}

function SupportRoute() {
  const navigate = useNavigate();
  return <LazySupportPage onNavigate={(path) => navigate(path)} />;
}

function SettingsRoute() {
  const navigate = useNavigate();
  const { user, clearSessionAfterDeletion } = useAuthSession();
  if (!user) return null;
  return (
    <LazySettingsPage
      user={user}
      csrfToken={null}
      onAccountDeleted={() => {
        clearSessionAfterDeletion();
        navigate('/login', { replace: true });
      }}
    />
  );
}

export const appRoutes: RouteObject[] = [
  {
    errorElement: <RouteErrorFallback scope="root" />,
    children: [
      {
        path: '/health',
        element: (
          <Suspense fallback={<LoadingState label="Verificando serviços..." />}>
            <LazyHealthStatusPage />
          </Suspense>
        ),
      },
      {
        path: '/verify-email',
        element: <VerifyEmailRoute />,
      },
      {
        path: '/reset-password',
        element: <ResetPasswordRoute />,
      },
      {
        element: <PublicOnly />,
        children: [
          { path: '/login', element: <LoginRoute /> },
          { path: '/register', element: <RegisterRoute /> },
          { path: '/forgot-password', element: <ForgotPasswordRoute /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppShell />,
            children: [
              {
                errorElement: <RouteErrorFallback scope="route" />,
                children: [
                  { index: true, element: <DashboardRoute /> },
                  { path: '/transactions', element: <LazyTransactionsPage csrfToken={null} /> },
                  { path: '/shared', element: <LazySharedTransactionsPage csrfToken={null} /> },
                  { path: '/accounts', element: <LazyAccountsPage csrfToken={null} /> },
                  { path: '/credit-cards', element: <LazyCreditCardsPage csrfToken={null} /> },
                  { path: '/categories', element: <LazyCategoriesPage csrfToken={null} /> },
                  { path: '/documents', element: <LazyDocumentsPage csrfToken={null} /> },
                  { path: '/support', element: <SupportRoute /> },
                  { path: '/settings', element: <SettingsRoute /> },
                  { path: '*', element: <NotFoundPage /> },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(appRoutes);
}
