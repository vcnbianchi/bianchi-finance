import { API_ERROR_CODES } from '@bianchi-finance/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMemoryCsrfToken, queryKeys } from '../../../shared/api/index.js';
import { createJsonResponse, renderWithProviders } from '../../../test/renderWithProviders.js';
import { AuthSessionProvider } from '../hooks/AuthSessionProvider.js';
import { LoginPage } from './LoginPage.js';

const TEST_USER = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Ana Carolina',
  email: 'ana@exemplo.com',
  timezone: 'America/Sao_Paulo',
  defaultCurrencyCode: 'BRL',
};

function stubAuthFetch(handlers: {
  config?: { registrationEnabled: boolean; emailDeliveryConfigured: boolean };
  login?: () => Response;
  resend?: () => Response;
}) {
  const config = handlers.config ?? { registrationEnabled: true, emailDeliveryConfigured: true };
  const fetchMock = vi.fn().mockImplementation((input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? 'GET';

    if (url === '/auth/me') {
      return Promise.resolve(
        createJsonResponse({ error: 'Não autenticado', code: API_ERROR_CODES.AUTH_REQUIRED, requestId: 'r-me' }, 401),
      );
    }
    if (url === '/auth/config') {
      return Promise.resolve(createJsonResponse(config));
    }
    if (url === '/auth/login' && method === 'POST' && handlers.login) {
      return Promise.resolve(handlers.login());
    }
    if (url === '/auth/resend-verification' && method === 'POST' && handlers.resend) {
      return Promise.resolve(handlers.resend());
    }
    return Promise.resolve(createJsonResponse({}, 404));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('LoginPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('submits valid credentials and populates authenticated session + CSRF token', async () => {
    const user = userEvent.setup();
    const fetchMock = stubAuthFetch({
      login: () => createJsonResponse({ user: TEST_USER, csrfToken: 'csrf-login-ok' }),
    });

    const { queryClient } = renderWithProviders(
      <AuthSessionProvider>
        <LoginPage />
      </AuthSessionProvider>,
      { initialEntries: ['/login'] },
    );

    await user.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'SenhaSegura123!');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() => {
      expect(queryClient.getQueryData(queryKeys.auth.me())).toEqual(TEST_USER);
    });
    expect(getMemoryCsrfToken()).toBe('csrf-login-ok');
    expect(fetchMock).toHaveBeenCalledWith(
      '/auth/login',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );
  });

  it('renders an alert banner on invalid credentials', async () => {
    const user = userEvent.setup();
    stubAuthFetch({
      login: () =>
        createJsonResponse(
          { error: 'E-mail ou senha inválidos.', code: API_ERROR_CODES.INVALID_CREDENTIALS, requestId: 'r-401' },
          401,
        ),
    });

    renderWithProviders(
      <AuthSessionProvider>
        <LoginPage />
      </AuthSessionProvider>,
      { initialEntries: ['/login'] },
    );

    await user.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'SenhaErrada123!');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha inválidos.');
  });

  it('offers resend verification CTA when login fails with EMAIL_NOT_VERIFIED', async () => {
    const user = userEvent.setup();
    const fetchMock = stubAuthFetch({
      login: () =>
        createJsonResponse(
          {
            error: 'Confirme seu e-mail antes de entrar.',
            code: API_ERROR_CODES.EMAIL_NOT_VERIFIED,
            requestId: 'r-verify',
          },
          403,
        ),
      resend: () => createJsonResponse({ message: 'Se o e-mail existir, enviamos um novo link de verificação.' }),
    });

    renderWithProviders(
      <AuthSessionProvider>
        <LoginPage />
      </AuthSessionProvider>,
      { initialEntries: ['/login'] },
    );

    await user.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'SenhaSegura123!');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    const resendBtn = await screen.findByRole('button', { name: 'Reenviar e-mail de verificação' });
    await user.click(resendBtn);

    expect(await screen.findByText(/enviamos um novo link de verificação/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/auth/resend-verification', expect.objectContaining({ method: 'POST' }));
  });

  it('hides registration and password-recovery links when disabled by server config', async () => {
    stubAuthFetch({
      config: { registrationEnabled: false, emailDeliveryConfigured: false },
    });

    renderWithProviders(
      <AuthSessionProvider>
        <LoginPage />
      </AuthSessionProvider>,
      { initialEntries: ['/login'] },
    );

    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Criar conta' })).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: 'Esqueci minha senha' })).not.toBeInTheDocument();
  });
});
