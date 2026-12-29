import {
  isSessionExpiredErrorCode,
  type AuthConfigResponse,
  type AuthMessageResponse,
  type AuthSessionResponse,
  type AuthUser,
  type RegisterAccountResponse,
} from '@bianchi-finance/shared';
import {
  ApiError,
  buildCsrfHeaders,
  getCsrfTokenFromDocument,
  parseApiErrorResponse,
  readCookieFromString,
} from './httpClient.js';

export { ApiError, getCsrfTokenFromDocument, readCookieFromString };

export async function fetchAuthConfig(): Promise<AuthConfigResponse> {
  const response = await fetch('/auth/config', {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    return {
      registrationEnabled: false,
      emailDeliveryConfigured: false,
    };
  }

  return (await response.json()) as AuthConfigResponse;
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const response = await fetch('/auth/me', {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    const error = await parseApiErrorResponse(response, {
      fallbackMessage: 'Não foi possível verificar sua sessão.',
      notifyOnSessionExpired: false,
    });
    if (error.isSessionExpired() || error.status === 401) {
      return null;
    }
    throw error;
  }

  const payload = (await response.json()) as { user: AuthUser };
  return payload.user;
}

export async function loginWithPassword(email: string, password: string): Promise<AuthSessionResponse> {
  const response = await fetch('/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });

  if (!response.ok) {
    throw await parseApiErrorResponse(response, {
      fallbackMessage: 'E-mail ou senha inválidos.',
      notifyOnSessionExpired: false,
    });
  }

  return (await response.json()) as AuthSessionResponse;
}

export async function registerAccount(name: string, email: string, password: string): Promise<RegisterAccountResponse> {
  const response = await fetch('/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ name, email, password }),
  });

  if (!response.ok) {
    throw await parseApiErrorResponse(response, {
      fallbackMessage: 'Não foi possível concluir o cadastro com os dados informados.',
      notifyOnSessionExpired: false,
    });
  }

  return (await response.json()) as RegisterAccountResponse;
}

export async function verifyEmailToken(token: string): Promise<AuthMessageResponse> {
  const response = await fetch('/auth/verify-email', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ token }),
  });

  if (!response.ok) {
    throw await parseApiErrorResponse(response, {
      fallbackMessage: 'Link de verificação inválido ou expirado.',
      notifyOnSessionExpired: false,
    });
  }

  return (await response.json()) as AuthMessageResponse;
}

export async function resendVerificationEmail(email: string): Promise<AuthMessageResponse> {
  const response = await fetch('/auth/resend-verification', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ email }),
  });

  if (!response.ok) {
    throw await parseApiErrorResponse(response, {
      fallbackMessage: 'Não foi possível reenviar o e-mail de verificação.',
      notifyOnSessionExpired: false,
    });
  }

  return (await response.json()) as AuthMessageResponse;
}

export async function requestPasswordReset(email: string): Promise<AuthMessageResponse> {
  const response = await fetch('/auth/forgot-password', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ email }),
  });

  if (!response.ok) {
    throw await parseApiErrorResponse(response, {
      fallbackMessage: 'Não foi possível solicitar a recuperação de senha.',
      notifyOnSessionExpired: false,
    });
  }

  return (await response.json()) as AuthMessageResponse;
}

export async function resetPasswordWithToken(token: string, newPassword: string): Promise<AuthMessageResponse> {
  const response = await fetch('/auth/reset-password', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ token, newPassword }),
  });

  if (!response.ok) {
    throw await parseApiErrorResponse(response, {
      fallbackMessage: 'Não foi possível redefinir sua senha.',
      notifyOnSessionExpired: false,
    });
  }

  return (await response.json()) as AuthMessageResponse;
}

export async function logoutSession(csrfTokenOverride?: string | null): Promise<void> {
  const response = await fetch('/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...buildCsrfHeaders(csrfTokenOverride),
    },
  });

  if (!response.ok) {
    const error = await parseApiErrorResponse(response, {
      fallbackMessage: 'Não foi possível encerrar a sessão.',
      notifyOnSessionExpired: false,
    });
    if (isSessionExpiredErrorCode(error.code) || error.status === 401) {
      return;
    }
    throw error;
  }
}

export async function deleteAccountPermanently(password: string, csrfTokenOverride?: string | null): Promise<void> {
  const response = await fetch('/auth/account/delete', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...buildCsrfHeaders(csrfTokenOverride),
    },
    body: JSON.stringify({ password }),
  });

  if (!response.ok) {
    throw await parseApiErrorResponse(response, {
      fallbackMessage: 'Não foi possível excluir sua conta.',
      notifyOnSessionExpired: true,
    });
  }
}
