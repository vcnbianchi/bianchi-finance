import type { AuthSessionResponse, AuthUser } from '@bianchi-finance/shared';

const CSRF_COOKIE_NAME = 'bf_csrf';

export function readCookieFromString(cookieHeader: string, name: string): string | null {
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [rawKey, ...rawValParts] = part.trim().split('=');
    if (rawKey === name && rawValParts.length > 0) {
      return decodeURIComponent(rawValParts.join('='));
    }
  }
  return null;
}

export function getCsrfTokenFromDocument(): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  return readCookieFromString(document.cookie, CSRF_COOKIE_NAME);
}

export class AuthApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly data?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AuthApiError';
  }
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = (await response.json()) as { error?: unknown };
    if (typeof data.error === 'string' && data.error.length > 0) {
      return data.error;
    }
  } catch {
    // Ignore invalid JSON body and use fallback.
  }
  return fallback;
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const response = await fetch('/auth/me', {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    throw new AuthApiError(
      await parseErrorMessage(response, 'Não foi possível verificar sua sessão.'),
      response.status,
    );
  }

  const payload = (await response.json()) as { user: AuthUser };
  return payload.user;
}

export async function loginWithPassword(
  email: string,
  password: string,
): Promise<AuthSessionResponse> {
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
    throw new AuthApiError(
      await parseErrorMessage(response, 'E-mail ou senha inválidos.'),
      response.status,
    );
  }

  return (await response.json()) as AuthSessionResponse;
}

export async function registerAccount(
  name: string,
  email: string,
  password: string,
): Promise<AuthSessionResponse> {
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
    throw new AuthApiError(
      await parseErrorMessage(response, 'Não foi possível concluir o cadastro com os dados informados.'),
      response.status,
    );
  }

  return (await response.json()) as AuthSessionResponse;
}

export async function logoutSession(csrfTokenOverride?: string | null): Promise<void> {
  const csrfToken = csrfTokenOverride ?? getCsrfTokenFromDocument();
  const response = await fetch('/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
  });

  if (!response.ok && response.status !== 401) {
    throw new AuthApiError(
      await parseErrorMessage(response, 'Não foi possível encerrar a sessão.'),
      response.status,
    );
  }
}

export async function deleteAccountPermanently(
  password: string,
  csrfTokenOverride?: string | null,
): Promise<void> {
  const csrfToken = csrfTokenOverride ?? getCsrfTokenFromDocument();
  const response = await fetch('/auth/account/delete', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
    body: JSON.stringify({ password }),
  });

  if (!response.ok) {
    throw new AuthApiError(
      await parseErrorMessage(response, 'Não foi possível excluir sua conta.'),
      response.status,
    );
  }
}
