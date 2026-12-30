import {
  authConfigResponseSchema,
  authMeResponseSchema,
  authMessageResponseSchema,
  authSessionResponseSchema,
  isSessionExpiredErrorCode,
  registerAccountResponseSchema,
  type AuthConfigResponse,
  type AuthMessageResponse,
  type AuthSessionResponse,
  type AuthUser,
  type DeleteAccountBodyInput,
  type ForgotPasswordBodyInput,
  type LoginBodyInput,
  type RegisterAccountResponse,
  type RegisterBodyInput,
  type ResendVerificationBodyInput,
  type ResetPasswordBodyInput,
  type UpdateProfilePreferencesBodyInput,
  type VerifyEmailBodyInput,
} from '@bianchi-finance/shared';
import { ApiError, parseApiResponse, requestJson, requestVoid } from '../../../shared/api/index.js';

export async function fetchAuthConfig(signal?: AbortSignal): Promise<AuthConfigResponse> {
  const response = await fetch('/auth/config', {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
    signal,
  });

  if (!response.ok) {
    return {
      registrationEnabled: false,
      emailDeliveryConfigured: false,
    };
  }

  const raw: unknown = await response.json();
  return parseApiResponse(authConfigResponseSchema, raw, { url: '/auth/config', method: 'GET' });
}

export async function fetchCurrentUser(signal?: AbortSignal): Promise<AuthUser | null> {
  try {
    const payload = await requestJson('/auth/me', authMeResponseSchema, {
      signal,
      notifyOnSessionExpired: false,
      fallbackErrorMessage: 'Não foi possível verificar sua sessão.',
    });
    return payload.user;
  } catch (error) {
    if (error instanceof ApiError && (error.isSessionExpired() || error.status === 401)) {
      return null;
    }
    throw error;
  }
}

export async function loginWithPassword(email: string, password: string): Promise<AuthSessionResponse> {
  const body: LoginBodyInput = { email, password };
  return requestJson('/auth/login', authSessionResponseSchema, {
    method: 'POST',
    body,
    notifyOnSessionExpired: false,
    fallbackErrorMessage: 'E-mail ou senha inválidos.',
  });
}

export async function registerAccount(name: string, email: string, password: string): Promise<RegisterAccountResponse> {
  const body: RegisterBodyInput = { name, email, password };
  return requestJson('/auth/register', registerAccountResponseSchema, {
    method: 'POST',
    body,
    notifyOnSessionExpired: false,
    fallbackErrorMessage: 'Não foi possível concluir o cadastro com os dados informados.',
  });
}

export async function verifyEmailToken(token: string): Promise<AuthMessageResponse> {
  const body: VerifyEmailBodyInput = { token };
  return requestJson('/auth/verify-email', authMessageResponseSchema, {
    method: 'POST',
    body,
    notifyOnSessionExpired: false,
    fallbackErrorMessage: 'Link de verificação inválido ou expirado.',
  });
}

export async function resendVerificationEmail(email: string): Promise<AuthMessageResponse> {
  const body: ResendVerificationBodyInput = { email };
  return requestJson('/auth/resend-verification', authMessageResponseSchema, {
    method: 'POST',
    body,
    notifyOnSessionExpired: false,
    fallbackErrorMessage: 'Não foi possível reenviar o e-mail de verificação.',
  });
}

export async function requestPasswordReset(email: string): Promise<AuthMessageResponse> {
  const body: ForgotPasswordBodyInput = { email };
  return requestJson('/auth/forgot-password', authMessageResponseSchema, {
    method: 'POST',
    body,
    notifyOnSessionExpired: false,
    fallbackErrorMessage: 'Não foi possível solicitar a recuperação de senha.',
  });
}

export async function resetPasswordWithToken(token: string, newPassword: string): Promise<AuthMessageResponse> {
  const body: ResetPasswordBodyInput = { token, newPassword };
  return requestJson('/auth/reset-password', authMessageResponseSchema, {
    method: 'POST',
    body,
    notifyOnSessionExpired: false,
    fallbackErrorMessage: 'Não foi possível redefinir sua senha.',
  });
}

export async function logoutSession(): Promise<void> {
  try {
    await requestVoid('/auth/logout', {
      method: 'POST',
      notifyOnSessionExpired: false,
      fallbackErrorMessage: 'Não foi possível encerrar a sessão.',
    });
  } catch (error) {
    if (error instanceof ApiError && (isSessionExpiredErrorCode(error.code) || error.status === 401)) {
      return;
    }
    throw error;
  }
}

export async function updateProfilePreferences(patch: UpdateProfilePreferencesBodyInput): Promise<AuthUser> {
  const payload = await requestJson('/auth/preferences', authMeResponseSchema, {
    method: 'PATCH',
    body: patch,
    notifyOnSessionExpired: true,
    fallbackErrorMessage: 'Não foi possível atualizar suas preferências.',
  });
  return payload.user;
}

export async function deleteAccountPermanently(password: string): Promise<void> {
  const body: DeleteAccountBodyInput = { password };
  await requestVoid('/auth/account/delete', {
    method: 'POST',
    body,
    notifyOnSessionExpired: true,
    fallbackErrorMessage: 'Não foi possível excluir sua conta.',
  });
}
