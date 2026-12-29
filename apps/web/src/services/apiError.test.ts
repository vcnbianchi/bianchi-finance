import { API_ERROR_CODES, ERROR_CODES, IDEMPOTENCY_KEY_HEADER } from '@bianchi-finance/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, onSessionExpired, resolveApiErrorMessage } from './apiError.js';
import { createClientIdempotencyKey, parseApiErrorResponse, requestJson } from './httpClient.js';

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

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves user-facing messages for idempotency, version conflict, and natural-key import errors (#16)', () => {
    const versionConflict = new ApiError({
      status: 409,
      code: API_ERROR_CODES.VERSION_CONFLICT,
      message: 'raw conflict',
      requestId: 'req-ver',
      details: { expectedVersion: 1, currentVersion: 2 },
    });
    expect(resolveApiErrorMessage(versionConflict, 'fallback')).toContain('alterada');

    const idemConflict = new ApiError({
      status: 409,
      code: API_ERROR_CODES.IDEMPOTENCY_KEY_CONFLICT,
      message: 'raw idem',
      requestId: 'req-idem',
    });
    expect(resolveApiErrorMessage(idemConflict, 'fallback')).toContain('outros dados');

    const alreadyImported = new ApiError({
      status: 409,
      code: API_ERROR_CODES.IMPORT_ITEM_ALREADY_IMPORTED,
      message: 'raw imp',
      requestId: 'req-imp',
    });
    expect(resolveApiErrorMessage(alreadyImported, 'fallback')).toContain('já foi importado');
  });

  it('attaches Idempotency-Key header in requestJson when provided and generates valid client keys (#16)', async () => {
    const generatedKey = createClientIdempotencyKey();
    expect(generatedKey).toMatch(/^[A-Za-z0-9_.:-]{8,128}$/);

    const fetchMock = vi.fn().mockResolvedValue(makeJsonResponse(201, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await requestJson(
      '/transactions',
      { safeParse: (data) => ({ success: true, data: data as { ok: boolean } }) },
      {
        method: 'POST',
        body: { amountCents: 1000 },
        idempotencyKey: generatedKey,
      },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const callInit = fetchMock.mock.calls[0]?.[1] as RequestInit;
    const headers = callInit.headers as Record<string, string>;
    expect(headers[IDEMPOTENCY_KEY_HEADER]).toBe(generatedKey);
  });
});
