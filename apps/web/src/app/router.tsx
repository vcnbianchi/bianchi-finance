import { Suspense, lazy } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { LoadingState, RouteErrorFallback } from '../shared/ui/index.js';
import { AppShell } from './layouts/AppShell.js';
import { AuthLayout } from './layouts/AuthLayout.js';
import { NotFoundPage } from './layouts/NotFoundPage.js';
import { PublicOnly, RequireAuth } from './layouts/RouteGuards.js';

// Per-route lazy code-splitting via each feature's public `routes.ts` entrypoint (ADR-0014).
const LazyHealthStatusPage = lazy(() =>
  import('../features/health/routes.js').then((m) => ({ default: m.HealthStatusPage })),
);
const LazyLoginPage = lazy(() => import('../features/auth/routes.js').then((m) => ({ default: m.LoginPage })));
const LazyRegisterPage = lazy(() => import('../features/auth/routes.js').then((m) => ({ default: m.RegisterPage })));
const LazyForgotPasswordPage = lazy(() =>
  import('../features/auth/routes.js').then((m) => ({ default: m.ForgotPasswordPage })),
);
const LazyResetPasswordPage = lazy(() =>
  import('../features/auth/routes.js').then((m) => ({ default: m.ResetPasswordPage })),
);
const LazyVerifyEmailPage = lazy(() =>
  import('../features/auth/routes.js').then((m) => ({ default: m.VerifyEmailPage })),
);
const LazyDashboardPage = lazy(() =>
  import('../features/dashboard/routes.js').then((m) => ({ default: m.DashboardPage })),
);
const LazyTransactionsPage = lazy(() =>
  import('../features/transactions/routes.js').then((m) => ({ default: m.TransactionsPage })),
);
const LazySharedTransactionsPage = lazy(() =>
  import('../features/sharing/routes.js').then((m) => ({ default: m.SharedTransactionsPage })),
);
const LazyAccountsPage = lazy(() =>
  import('../features/accounts/routes.js').then((m) => ({ default: m.AccountsPage })),
);
const LazyCreditCardsPage = lazy(() =>
  import('../features/credit-cards/routes.js').then((m) => ({ default: m.CreditCardsPage })),
);
const LazyCategoriesPage = lazy(() =>
  import('../features/categories/routes.js').then((m) => ({ default: m.CategoriesPage })),
);
const LazyDocumentsPage = lazy(() =>
  import('../features/documents/routes.js').then((m) => ({ default: m.DocumentsPage })),
);
const LazySupportPage = lazy(() => import('../features/support/routes.js').then((m) => ({ default: m.SupportPage })));
const LazySettingsPage = lazy(() =>
  import('../features/settings/routes.js').then((m) => ({ default: m.SettingsPage })),
);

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
        element: <AuthLayout />,
        children: [
          { path: '/verify-email', element: <LazyVerifyEmailPage /> },
          { path: '/reset-password', element: <LazyResetPasswordPage /> },
          {
            element: <PublicOnly />,
            children: [
              { path: '/login', element: <LazyLoginPage /> },
              { path: '/register', element: <LazyRegisterPage /> },
              { path: '/forgot-password', element: <LazyForgotPasswordPage /> },
            ],
          },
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
                  { index: true, element: <LazyDashboardPage /> },
                  { path: '/transactions', element: <LazyTransactionsPage /> },
                  { path: '/shared', element: <LazySharedTransactionsPage /> },
                  { path: '/accounts', element: <LazyAccountsPage /> },
                  { path: '/credit-cards', element: <LazyCreditCardsPage /> },
                  { path: '/categories', element: <LazyCategoriesPage /> },
                  { path: '/documents', element: <LazyDocumentsPage /> },
                  { path: '/support', element: <LazySupportPage /> },
                  { path: '/settings', element: <LazySettingsPage /> },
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
