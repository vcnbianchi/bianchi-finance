import { API_ERROR_CODES, ERROR_CODES } from '@bianchi-finance/shared';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, onSessionExpired, resolveApiErrorMessage } from './apiError.js';
import { parseApiErrorResponse } from './httpClient.js';

function makeJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Frontend API Error handling (#15)', () => {
  it('extracts stable code, requestId, details, and message from API error envelope', async () => {
    const response = makeJsonResponse(409, {
      error: 'Categoria em uso.',
      code: API_ERROR_CODES.CATEGORY_IN_USE,
      requestId: 'req-abc-123',
      details: { transactionCount: 3 },
    });

    const parsed = await parseApiErrorResponse(response);
    expect(parsed).toBeInstanceOf(ApiError);
    expect(parsed.status).toBe(409);
    expect(parsed.code).toBe(API_ERROR_CODES.CATEGORY_IN_USE);
    expect(parsed.requestId).toBe('req-abc-123');
    expect(parsed.details).toEqual({ transactionCount: 3 });
    expect(parsed.isCode(API_ERROR_CODES.CATEGORY_IN_USE)).toBe(true);
    expect(parsed.isSessionExpired()).toBe(false);
  });

  it('triggers global session-expired listeners only for AUTH_REQUIRED / INVALID_SESSION', async () => {
    const listener = vi.fn();
    const unsubscribe = onSessionExpired(listener);

    try {
      await parseApiErrorResponse(
        makeJsonResponse(401, {
          error: 'Sessão inválida.',
          code: API_ERROR_CODES.INVALID_SESSION,
          requestId: 'req-expired',
        }),
      );
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener.mock.calls[0]?.[0]).toMatchObject({
        code: API_ERROR_CODES.INVALID_SESSION,
        requestId: 'req-expired',
      });

      // Invalid password on 401 must NOT trigger session expiry redirect
      await parseApiErrorResponse(
        makeJsonResponse(401, {
          error: 'Senha inválida.',
          code: API_ERROR_CODES.INVALID_PASSWORD,
          requestId: 'req-pass',
        }),
      );
      expect(listener).toHaveBeenCalledTimes(1);

      // Opting out (e.g., initial /auth/me check) must stay silent
      await parseApiErrorResponse(
        makeJsonResponse(401, {
          error: 'Autenticação obrigatória.',
          code: API_ERROR_CODES.AUTH_REQUIRED,
          requestId: 'req-me',
        }),
        { notifyOnSessionExpired: false },
      );
      expect(listener).toHaveBeenCalledTimes(1);
    } finally {
      unsubscribe();
    }
  });

  it('resolves user-facing messages by stable code, appends requestId on 5xx, and falls back safely', () => {
    const rateLimit = new ApiError({
      status: 429,
      code: ERROR_CODES.RATE_LIMIT_EXCEEDED,
      message: 'raw message',
      requestId: 'req-429',
    });
    expect(resolveApiErrorMessage(rateLimit, 'fallback')).toContain('Aguarde alguns instantes');

    const csrfError = new ApiError({
      status: 403,
      code: API_ERROR_CODES.INVALID_CSRF_TOKEN,
      message: 'raw csrf',
      requestId: 'req-csrf',
    });
    expect(resolveApiErrorMessage(csrfError, 'fallback')).toContain('Recarregue a página');

    const regClosed = new ApiError({
      status: 403,
      code: API_ERROR_CODES.REGISTRATION_CLOSED,
      message: 'raw closed',
      requestId: 'req-closed',
    });
    expect(resolveApiErrorMessage(regClosed, 'fallback')).toContain('desabilitado');

    const unverified = new ApiError({
      status: 403,
      code: API_ERROR_CODES.EMAIL_NOT_VERIFIED,
      message: 'raw unverified',
      requestId: 'req-unverified',
    });
    expect(resolveApiErrorMessage(unverified, 'fallback')).toContain('Confirme seu e-mail');

    const expiredToken = new ApiError({
      status: 400,
      code: API_ERROR_CODES.INVALID_OR_EXPIRED_TOKEN,
      message: 'raw token',
      requestId: 'req-tok',
    });
    expect(resolveApiErrorMessage(expiredToken, 'fallback')).toContain('inválido ou já expirou');

    const encryptedPdf = new ApiError({
      status: 400,
      code: API_ERROR_CODES.ENCRYPTED_PDF_UNSUPPORTED,
      message: 'raw',
      requestId: 'req-pdf',
    });
    expect(resolveApiErrorMessage(encryptedPdf, 'fallback')).toContain('protegidos por senha');

    const serverError = new ApiError({
      status: 500,
      code: ERROR_CODES.INTERNAL_ERROR,
      message: 'raw 500',
      requestId: 'req-500-xyz',
    });
    expect(resolveApiErrorMessage(serverError, 'fallback')).toContain('(Código: req-500-xyz)');

    const storageError = new ApiError({
      status: 503,
      code: ERROR_CODES.EXTERNAL_SERVICE_ERROR,
      message: 'raw 503',
      requestId: 'req-s3-down',
    });
    expect(resolveApiErrorMessage(storageError, 'fallback')).toContain('(Código: req-s3-down)');

    const validationError = new ApiError({
      status: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'O valor deve ser maior que zero.',
      requestId: 'req-val',
    });
    expect(resolveApiErrorMessage(validationError, 'fallback')).toBe('O valor deve ser maior que zero.');

    const unmappedDomainError = new ApiError({
      status: 400,
      code: 'SOME_SPECIFIC_DOMAIN_RULE',
      message: 'Regra de negócio específica.',
      requestId: 'req-dom',
    });
    expect(resolveApiErrorMessage(unmappedDomainError, 'fallback')).toBe('Regra de negócio específica.');

    expect(resolveApiErrorMessage('unexpected', 'Erro genérico.')).toBe('Erro genérico.');
  });
});
