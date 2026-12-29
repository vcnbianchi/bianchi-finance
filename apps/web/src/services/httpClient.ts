import type { ErrorCode } from '@bianchi-finance/shared';
import {
  ApiError,
  defaultErrorCodeForStatus,
  notifySessionExpired,
  onSessionExpired,
  resolveApiErrorMessage,
} from './apiError.js';

export { ApiError, onSessionExpired, resolveApiErrorMessage };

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

export function buildCsrfHeaders(csrfTokenOverride?: string | null): Record<string, string> {
  const token = csrfTokenOverride ?? getCsrfTokenFromDocument();
  return token ? { 'x-csrf-token': token } : {};
}

export interface ParseApiErrorOptions {
  fallbackMessage?: string;
  notifyOnSessionExpired?: boolean;
}

export async function parseApiErrorResponse(
  response: Response,
  optionsOrFallback?: string | ParseApiErrorOptions,
): Promise<ApiError> {
  const options: ParseApiErrorOptions =
    typeof optionsOrFallback === 'string' ? { fallbackMessage: optionsOrFallback } : (optionsOrFallback ?? {});

  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  const message =
    typeof data.error === 'string' && data.error.trim().length > 0
      ? data.error
      : typeof data.message === 'string' && data.message.trim().length > 0
        ? data.message
        : (options.fallbackMessage ?? `Erro na requisição (${response.status}).`);

  const code: ErrorCode =
    typeof data.code === 'string' && data.code.trim().length > 0
      ? (data.code as ErrorCode)
      : defaultErrorCodeForStatus(response.status);

  const requestId = typeof data.requestId === 'string' && data.requestId.trim().length > 0 ? data.requestId : null;

  const apiError = new ApiError({
    message,
    status: response.status,
    code,
    requestId,
    details: data.details,
    data,
  });

  if (options.notifyOnSessionExpired !== false && apiError.isSessionExpired()) {
    notifySessionExpired(apiError);
  }

  return apiError;
}

export async function requestJson<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    csrfTokenOverride?: string | null;
    signal?: AbortSignal;
    notifyOnSessionExpired?: boolean;
  } = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(method !== 'GET' && method !== 'HEAD' ? buildCsrfHeaders(options.csrfTokenOverride) : {}),
  };

  const response = await fetch(url, {
    method,
    credentials: 'include',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  if (!response.ok) {
    throw await parseApiErrorResponse(response, {
      notifyOnSessionExpired: options.notifyOnSessionExpired,
    });
  }

  return (await response.json()) as T;
}
