import { API_ERROR_CODES } from '@bianchi-finance/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthSessionProvider, useAuthSession } from '../features/auth/index.js';
import {
  ApiError,
  createAppQueryClient,
  getMemoryCsrfToken,
  notifySessionExpired,
  queryKeys,
  setMemoryCsrfToken,
} from '../shared/api/index.js';
import { ThemeProvider, ToastProvider } from '../shared/providers/index.js';
import { NotFoundPage } from './layouts/NotFoundPage.js';
import { PublicOnly, RequireAuth } from './layouts/RouteGuards.js';

function FakeLoginScreen() {
  const { setAuthenticatedSession } = useAuthSession();
  return (
    <div>
      <h1>Tela de Login</h1>
      <button
        type="button"
        onClick={() =>
          setAuthenticatedSession({
            user: VALID_TEST_USER,
            csrfToken: 'csrf-fresh-token',
          })
        }
      >
        Simular Login
      </button>
    </div>
  );
}

function renderTestRouter(
  initialEntries: string[],
  initialUser: { id: string; name: string; email: string; timezone: string; defaultCurrencyCode: string } | null,
) {
  let currentUser = initialUser;
  const queryClient = createAppQueryClient();
  const fetchMock = vi.fn().mockImplementation((input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url === '/auth/me') {
      if (!currentUser) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: 'Auth required', code: 'AUTH_REQUIRED', requestId: 'r1' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ user: currentUser }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }
    if (url === '/auth/config') {
      return Promise.resolve(
        new Response(JSON.stringify({ registrationEnabled: true, emailDeliveryConfigured: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }
    return Promise.resolve(new Response('{}', { status: 404 }));
  });
  vi.stubGlobal('fetch', fetchMock);

  const router = createMemoryRouter(
    [
      { path: '/health', element: <h1>Health OK</h1> },
      {
        element: <PublicOnly />,
        children: [{ path: '/login', element: <FakeLoginScreen /> }],
      },
      {
        element: <RequireAuth />,
        children: [
          { path: '/', element: <h1>Painel Inicial</h1> },
          { path: '/transactions', element: <h1>Lista de Transações</h1> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
    { initialEntries },
  );

  render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthSessionProvider>
            <RouterProvider router={router} />
          </AuthSessionProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>,
  );

  return {
    queryClient,
    router,
    setServerUser(
      next: { id: string; name: string; email: string; timezone: string; defaultCurrencyCode: string } | null,
    ) {
      currentUser = next;
    },
  };
}

const VALID_TEST_USER = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Ana',
  email: 'ana@test.com',
  timezone: 'America/Sao_Paulo',
  defaultCurrencyCode: 'BRL',
};

describe('RouteGuards, 404, and session expiration isolation (ADR-0014)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated visitors from private routes to /login', async () => {
    renderTestRouter(['/transactions'], null);
    expect(await screen.findByRole('heading', { name: 'Tela de Login' })).toBeInTheDocument();
  });

  it('allows public /health without authentication', async () => {
    renderTestRouter(['/health'], null);
    expect(await screen.findByRole('heading', { name: 'Health OK' })).toBeInTheDocument();
  });

  it('redirects authenticated visitors away from /login to /', async () => {
    renderTestRouter(['/login'], VALID_TEST_USER);
    expect(await screen.findByRole('heading', { name: 'Painel Inicial' })).toBeInTheDocument();
  });

  it('renders friendly 404 page for unknown authenticated routes', async () => {
    renderTestRouter(['/rota-inexistente'], VALID_TEST_USER);
    expect(await screen.findByRole('heading', { name: 'Página não encontrada' })).toBeInTheDocument();
  });

  it('clears cached queries, mutationCache, and CSRF token when session expires via 401 event', async () => {
    const { queryClient } = renderTestRouter(['/transactions'], VALID_TEST_USER);
    expect(await screen.findByRole('heading', { name: 'Lista de Transações' })).toBeInTheDocument();

    setMemoryCsrfToken('csrf-sensitive-token');
    queryClient.setQueryData(queryKeys.accounts.all, [{ id: 'acc-1', name: 'Conta Privada' }]);
    queryClient.getMutationCache().build(queryClient, { mutationFn: async () => 'secret-result' });
    expect(queryClient.getQueryData(queryKeys.accounts.all)).toBeDefined();
    expect(queryClient.getMutationCache().getAll().length).toBeGreaterThan(0);

    act(() => {
      notifySessionExpired(
        new ApiError({
          status: 401,
          code: API_ERROR_CODES.INVALID_SESSION,
          message: 'Sessão expirada',
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Tela de Login' })).toBeInTheDocument();
    });
    expect(queryClient.getQueryData(queryKeys.accounts.all)).toBeUndefined();
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
    expect(getMemoryCsrfToken()).toBeNull();
  });

  it('clears financial cache and CSRF token when a background /auth/me refetch discovers session expiration', async () => {
    const { queryClient, setServerUser } = renderTestRouter(['/transactions'], VALID_TEST_USER);
    expect(await screen.findByRole('heading', { name: 'Lista de Transações' })).toBeInTheDocument();

    setMemoryCsrfToken('csrf-active-session');
    queryClient.setQueryData(queryKeys.accounts.all, [{ id: 'acc-1', name: 'Conta Privada' }]);

    setServerUser(null);
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: queryKeys.auth.me() });
    });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Tela de Login' })).toBeInTheDocument();
    });
    expect(queryClient.getQueryData(queryKeys.accounts.all)).toBeUndefined();
    expect(getMemoryCsrfToken()).toBeNull();
  });

  it('redirects from /login to originally requested route after setAuthenticatedSession', async () => {
    const user = userEvent.setup();
    renderTestRouter(['/transactions'], null);
    expect(await screen.findByRole('heading', { name: 'Tela de Login' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Simular Login' }));
    expect(await screen.findByRole('heading', { name: 'Lista de Transações' })).toBeInTheDocument();
  });
});
