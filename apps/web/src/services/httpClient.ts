import { IDEMPOTENCY_KEY_HEADER, type ContractSchema, type ErrorCode } from '@bianchi-finance/shared';
import {
  ApiContractError,
  ApiError,
  defaultErrorCodeForStatus,
  notifySessionExpired,
  onSessionExpired,
  resolveApiErrorMessage,
} from './apiError.js';

export { ApiContractError, ApiError, onSessionExpired, resolveApiErrorMessage };

const CSRF_COOKIE_NAME = 'bf_csrf';

export function shouldValidateApiResponses(): boolean {
  const env = (import.meta as { env?: { DEV?: boolean; MODE?: string } }).env;
  return Boolean(env?.DEV || env?.MODE === 'test');
}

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

export function createClientIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `op-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export interface PayloadIdempotencySlot {
  signature: string;
  key: string;
}

export function resolveIdempotencyKeyForPayload(
  slotRef: { current: PayloadIdempotencySlot | null },
  payload: unknown,
): string {
  const signature = JSON.stringify(payload);
  if (slotRef.current && slotRef.current.signature === signature) {
    return slotRef.current.key;
  }
  const key = createClientIdempotencyKey();
  slotRef.current = { signature, key };
  return key;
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

export function parseApiResponse<T>(
  schema: ContractSchema<T>,
  payload: unknown,
  context: { url: string; method: string },
  options?: { validate?: boolean },
): T {
  const shouldValidate = options?.validate ?? shouldValidateApiResponses();
  if (!shouldValidate) {
    return payload as T;
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const contractError = new ApiContractError({
      url: context.url,
      method: context.method,
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
      })),
    });
    console.error(contractError.message);
    throw contractError;
  }

  return parsed.data;
}

export interface RequestBaseOptions {
  method?: string;
  body?: unknown;
  csrfTokenOverride?: string | null;
  idempotencyKey?: string | null;
  signal?: AbortSignal;
  notifyOnSessionExpired?: boolean;
  fallbackErrorMessage?: string;
}

function buildRequestInit(options: RequestBaseOptions): { method: string; init: RequestInit } {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(method !== 'GET' && method !== 'HEAD' ? buildCsrfHeaders(options.csrfTokenOverride) : {}),
    ...(options.idempotencyKey ? { [IDEMPOTENCY_KEY_HEADER]: options.idempotencyKey } : {}),
  };

  return {
    method,
    init: {
      method,
      credentials: 'include',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    },
  };
}

export async function requestJson<T>(
  url: string,
  schema: ContractSchema<T>,
  options: RequestBaseOptions = {},
): Promise<T> {
  const { method, init } = buildRequestInit(options);
  const response = await fetch(url, init);

  if (!response.ok) {
    throw await parseApiErrorResponse(response, {
      fallbackMessage: options.fallbackErrorMessage,
      notifyOnSessionExpired: options.notifyOnSessionExpired,
    });
  }

  const rawPayload: unknown = await response.json();
  return parseApiResponse(schema, rawPayload, { url, method });
}

export async function requestVoid(url: string, options: RequestBaseOptions = {}): Promise<void> {
  const { init } = buildRequestInit(options);
  const response = await fetch(url, init);

  if (response.status === 204) {
    return;
  }

  if (!response.ok) {
    throw await parseApiErrorResponse(response, {
      fallbackMessage: options.fallbackErrorMessage,
      notifyOnSessionExpired: options.notifyOnSessionExpired,
    });
  }
}
