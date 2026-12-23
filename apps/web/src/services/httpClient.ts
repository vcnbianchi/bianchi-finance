import { AuthApiError, getCsrfTokenFromDocument } from './authClient.js';

export function buildCsrfHeaders(csrfTokenOverride?: string | null): Record<string, string> {
  const token = csrfTokenOverride ?? getCsrfTokenFromDocument();
  return token ? { 'x-csrf-token': token } : {};
}

export async function parseApiErrorResponse(
  response: Response,
  fallbackMessage?: string,
): Promise<AuthApiError> {
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  const message =
    typeof data.error === 'string'
      ? data.error
      : typeof data.message === 'string'
        ? data.message
        : (fallbackMessage ?? `Erro na requisição (${response.status}).`);
  return new AuthApiError(message, response.status, data);
}

export async function requestJson<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    csrfTokenOverride?: string | null;
    signal?: AbortSignal;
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
    throw await parseApiErrorResponse(response);
  }

  return (await response.json()) as T;
}
