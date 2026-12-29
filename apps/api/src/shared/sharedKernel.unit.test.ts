import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  API_ERROR_CODES,
  ConflictError,
  DomainError,
  ERROR_CODES,
  ExternalServiceError,
  NotFoundError,
  ValidationError,
} from './domain/errors/domainError.js';
import { Email } from './domain/value-objects/email.js';
import { IsoDate } from './domain/value-objects/isoDate.js';
import { MoneyCents } from './domain/value-objects/moneyCents.js';
import { InProcessDomainEventBus } from './infrastructure/events/inProcessDomainEventBus.js';
import { formatApiError } from './presentation/filters/errorResponseFormatter.js';
import { ZodValidationPipe } from './presentation/pipes/zodValidationPipe.js';
import { parseUuidOrBadRequest } from './presentation/schemas/commonSchemas.js';

describe('Shared Kernel — Domain Value Objects', () => {
  it('validates and operates on MoneyCents safely', () => {
    const a = MoneyCents.positive(1500);
    const b = MoneyCents.nonNegative(500);
    expect(a.add(b).toNumber()).toBe(2000);
    expect(a.subtract(b).toNumber()).toBe(1000);
    expect(MoneyCents.zero().isZero()).toBe(true);

    expect(() => MoneyCents.fromCents(12.5)).toThrow(ValidationError);
    expect(() => MoneyCents.positive(0)).toThrow(ValidationError);
    expect(() => MoneyCents.nonNegative(-1)).toThrow(ValidationError);
  });

  it('parses and rejects invalid calendar IsoDate values', () => {
    const date = IsoDate.parse('2026-02-28');
    expect(date.year).toBe(2026);
    expect(date.month).toBe(2);
    expect(date.day).toBe(28);
    expect(date.toString()).toBe('2026-02-28');

    expect(() => IsoDate.parse('2026-02-29')).toThrow(ValidationError);
    expect(() => IsoDate.parse('28-02-2026')).toThrow(ValidationError);
  });

  it('normalizes and validates Email values', () => {
    const email = Email.create('  Alice@Example.COM ');
    expect(email.toString()).toBe('alice@example.com');
    expect(email.equals(Email.create('alice@example.com'))).toBe(true);
    expect(() => Email.create('invalid-email')).toThrow(ValidationError);
  });
});

describe('Shared Kernel — InProcessDomainEventBus', () => {
  it('dispatches subscribed handlers in order and supports unsubscribe', async () => {
    const bus = new InProcessDomainEventBus();
    const trace: string[] = [];

    const offFirst = bus.subscribe('UserRegistered', async (event) => {
      trace.push(`first:${String(event.payload)}`);
    });
    bus.subscribe('UserRegistered', async (event) => {
      trace.push(`second:${String(event.payload)}`);
    });

    await bus.publish({ name: 'UserRegistered', occurredAt: new Date(), payload: 'u1' });
    offFirst();
    await bus.publish({ name: 'UserRegistered', occurredAt: new Date(), payload: 'u2' });

    expect(trace).toEqual(['first:u1', 'second:u1', 'second:u2']);
  });
});

describe('Shared Kernel — Error Formatting (#15) and ZodValidationPipe', () => {
  it('formats DomainError preserving statusCode, stable code, message, and requestId', () => {
    const formatted = formatApiError(
      new NotFoundError('Conta financeira não encontrada.', 'FINANCIAL_ACCOUNT_NOT_FOUND'),
      'req-123',
    );

    expect(formatted.statusCode).toBe(404);
    expect(formatted.shouldLogAsServerError).toBe(false);
    expect(formatted.body).toEqual({
      error: 'Conta financeira não encontrada.',
      code: 'FINANCIAL_ACCOUNT_NOT_FOUND',
      requestId: 'req-123',
    });
  });

  it('preserves Fastify native 4xx errors instead of masking them as 500', () => {
    const invalidJson = formatApiError(
      Object.assign(new Error('Unexpected token'), {
        statusCode: 400,
        code: 'FST_ERR_CTP_INVALID_JSON_BODY',
      }),
      'req-json',
    );
    expect(invalidJson.statusCode).toBe(400);
    expect(invalidJson.body.code).toBe(ERROR_CODES.INVALID_JSON_BODY);
    expect(invalidJson.body.requestId).toBe('req-json');

    const tooLarge = formatApiError(
      Object.assign(new Error('Request body is too large'), {
        statusCode: 413,
        code: 'FST_ERR_CTP_BODY_TOO_LARGE',
      }),
      'req-big',
    );
    expect(tooLarge.statusCode).toBe(413);
    expect(tooLarge.body.code).toBe(ERROR_CODES.PAYLOAD_TOO_LARGE);

    const rateLimited = formatApiError(Object.assign(new Error('Rate limit exceeded'), { statusCode: 429 }), 'req-429');
    expect(rateLimited.statusCode).toBe(429);
    expect(rateLimited.body.code).toBe(ERROR_CODES.RATE_LIMIT_EXCEEDED);
  });

  it('masks unknown errors as 500 without leaking sensitive details', () => {
    const formatted = formatApiError(new Error('postgresql://secret@host/db'), 'req-500');
    expect(formatted.statusCode).toBe(500);
    expect(formatted.shouldLogAsServerError).toBe(true);
    expect(formatted.body).toEqual({
      error: 'Erro interno inesperado. Tente novamente mais tarde.',
      code: ERROR_CODES.INTERNAL_ERROR,
      requestId: 'req-500',
    });
  });

  it('validates payloads via ZodValidationPipe and throws DomainError with VALIDATION_ERROR', () => {
    const pipe = new ZodValidationPipe(
      z.object({
        name: z.string().min(2, 'Nome muito curto.'),
      }),
    );

    expect(pipe.transform({ name: 'Carteira' })).toEqual({ name: 'Carteira' });

    try {
      pipe.transform({ name: 'A' });
      expect.unreachable('Expected ValidationError');
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      const domainError = error as DomainError;
      expect(domainError.statusCode).toBe(400);
      expect(domainError.code).toBe(ERROR_CODES.VALIDATION_ERROR);
      expect(domainError.message).toBe('Nome muito curto.');
    }

    const conflict = new ConflictError('Duplicado.', 'DUPLICATE_ITEM');
    expect(conflict.statusCode).toBe(409);
    expect(conflict.code).toBe('DUPLICATE_ITEM');
  });

  it('keeps structured details inside body.details and formats ExternalServiceError as 503', () => {
    const categoryInUse = formatApiError(
      new ConflictError('Categoria em uso.', API_ERROR_CODES.CATEGORY_IN_USE, { transactionCount: 3 }),
      'req-cat',
    );
    expect(categoryInUse.statusCode).toBe(409);
    expect(categoryInUse.body).toEqual({
      error: 'Categoria em uso.',
      code: API_ERROR_CODES.CATEGORY_IN_USE,
      requestId: 'req-cat',
      details: { transactionCount: 3 },
    });
    expect('transactionCount' in categoryInUse.body).toBe(false);

    const storageError = formatApiError(
      new ExternalServiceError(
        'Serviço de armazenamento temporariamente indisponível.',
        ERROR_CODES.EXTERNAL_SERVICE_ERROR,
        503,
        undefined,
        new Error('ECONNREFUSED'),
      ),
      'req-s3',
    );
    expect(storageError.statusCode).toBe(503);
    expect(storageError.shouldLogAsServerError).toBe(true);
    expect(storageError.body).toEqual({
      error: 'Serviço de armazenamento temporariamente indisponível.',
      code: ERROR_CODES.EXTERNAL_SERVICE_ERROR,
      requestId: 'req-s3',
    });
  });

  it('rejects malformed UUID path parameters with 400 INVALID_UUID', () => {
    const validUuid = '11111111-1111-4111-8111-111111111111';
    expect(parseUuidOrBadRequest(validUuid)).toBe(validUuid);

    try {
      parseUuidOrBadRequest('not-a-uuid', 'Identificador inválido.');
      expect.unreachable('Expected ValidationError');
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      const err = error as ValidationError;
      expect(err.statusCode).toBe(400);
      expect(err.code).toBe(ERROR_CODES.INVALID_UUID);
    }
  });
});
