import { healthResponseSchema } from '@bianchi-finance/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiContractError,
  ApiError,
  parseApiResponse,
  requestJson,
  requestVoid,
  resolveApiErrorMessage,
  shouldValidateApiResponses,
} from './httpClient.js';

describe('httpClient response contract validation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('enables response contract validation by default in test/dev environment', () => {
    expect(shouldValidateApiResponses()).toBe(true);
  });

  it('validates and returns parsed JSON when payload matches the shared contract schema', async () => {
    const validHealth = {
      status: 'ok',
      service: 'bianchi-finance-api',
      timestamp: '2026-04-01T12:00:00.000Z',
      dependencies: { database: 'up', storage: 'up' },
    };

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(validHealth), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    const result = await requestJson('/health', healthResponseSchema);
    expect(result).toEqual(validHealth);
  });

  it('throws ApiContractError in dev/test when API response drifts from the schema without leaking payload values', async () => {
    const driftedPayload = {
      status: 'ok',
      service: 'bianchi-finance-api',
      timestamp: '2026-04-01T12:00:00.000Z',
      dependencies: { database: 'SECRET_TOKEN_999' },
    };

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() =>
        Promise.resolve(
          new Response(JSON.stringify(driftedPayload), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
      ),
    );

    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(requestJson('/health', healthResponseSchema)).rejects.toThrow(ApiContractError);

    try {
      await requestJson('/health', healthResponseSchema);
    } catch (error) {
      expect(error).toBeInstanceOf(ApiContractError);
      const contractError = error as ApiContractError;
      expect(contractError.url).toBe('/health');
      expect(contractError.method).toBe('GET');
      expect(contractError.issues.some((issue) => issue.path === 'dependencies.database')).toBe(true);
      expect(contractError.message).not.toContain('SECRET_TOKEN_999');
      expect(resolveApiErrorMessage(contractError, 'Fallback')).toBe(contractError.message);
      expect(consoleErrorSpy).toHaveBeenCalledWith(contractError.message);
    }
  });

  it('skips runtime validation when validate is false (production behavior)', () => {
    const raw = { unexpected: true };
    const result = parseApiResponse(healthResponseSchema, raw, { url: '/health', method: 'GET' }, { validate: false });
    expect(result).toBe(raw);
  });

  it('handles 204 responses via requestVoid and sends CSRF header for mutations', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await requestVoid('/transactions/11111111-1111-4111-8111-111111111111', {
      method: 'DELETE',
      csrfTokenOverride: 'csrf-123',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)['x-csrf-token']).toBe('csrf-123');
  });

  it('still throws ApiError with code and requestId on non-OK HTTP responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: 'Não encontrado.',
            code: 'NOT_FOUND',
            requestId: 'req-abc',
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    await expect(requestJson('/health', healthResponseSchema)).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      code: 'NOT_FOUND',
      requestId: 'req-abc',
    } satisfies Partial<ApiError>);
  });
});
