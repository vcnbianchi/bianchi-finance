import { MAX_MONEY_CENTS } from '@bianchi-finance/shared';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { parseDbSafeIntCents } from './infrastructure/database/moneyColumn.js';
import {
  IDEMPOTENCY_KEY_TTL_MS,
  IdempotencyExecutor,
  hashCanonicalRequestPayload,
  normalizeAndValidateIdempotencyKey,
} from './application/services/idempotencyExecutor.js';
import type { IdempotencyStore, StoredIdempotencyRecord } from './application/ports/idempotencyStore.js';
import type { UnitOfWork } from './application/ports/unitOfWork.js';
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
    expect(() => MoneyCents.fromCents(MAX_MONEY_CENTS + 1)).toThrow(ValidationError);
    expect(() => MoneyCents.fromCents(Number.MAX_SAFE_INTEGER + 1)).toThrow(ValidationError);
    expect(() => MoneyCents.positive(0)).toThrow(ValidationError);
    expect(() => MoneyCents.nonNegative(-1)).toThrow(ValidationError);

    expect(parseDbSafeIntCents('12500')).toBe(12500);
    expect(parseDbSafeIntCents(null)).toBe(0);
    expect(() => parseDbSafeIntCents('9007199254740992')).toThrow(RangeError);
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

describe('Shared Kernel — IdempotencyExecutor (unit)', () => {
  function createInMemoryIdempotencyHarness(initialDate: Date) {
    let now = initialDate;
    const records = new Map<string, StoredIdempotencyRecord>();
    let nextId = 1;

    const store: IdempotencyStore = {
      async acquireTransactionLock() {},
      async findByKey(ownerUserId, scope, idempotencyKey) {
        return records.get(`${ownerUserId}:${scope}:${idempotencyKey}`) ?? null;
      },
      async save(input) {
        records.set(`${input.ownerUserId}:${input.scope}:${input.idempotencyKey}`, {
          id: `rec-${nextId++}`,
          ...input,
        });
      },
      async deleteById(id) {
        for (const [k, v] of records.entries()) {
          if (v.id === id) records.delete(k);
        }
      },
      async deleteExpired(cutoff) {
        let count = 0;
        for (const [k, v] of records.entries()) {
          if (v.expiresAt.getTime() < cutoff.getTime()) {
            records.delete(k);
            count += 1;
          }
        }
        return count;
      },
    };

    const unitOfWork: UnitOfWork = {
      runInTransaction: async <T>(work: () => Promise<T>) => work(),
      runAsUser: async <T>(_userId: string, work: () => Promise<T>) => work(),
      runAsSystem: async <T>(work: () => Promise<T>) => work(),
    };

    const executor = new IdempotencyExecutor(store, unitOfWork, {
      now: () => now,
      todayIsoDate: () => '2026-06-10',
    });

    return {
      executor,
      advanceMs: (ms: number) => {
        now = new Date(now.getTime() + ms);
      },
    };
  }

  it('replays cached result for identical payload regardless of JSON key order and rejects divergent payloads', async () => {
    const { executor } = createInMemoryIdempotencyHarness(new Date('2026-06-10T10:00:00.000Z'));
    let calls = 0;

    const first = await executor.execute({
      ownerUserId: 'user-1',
      scope: 'transactions:create',
      idempotencyKey: 'tx-create-0001',
      requestPayload: { amountCents: 1000, description: 'Almoço', nested: { b: 2, a: 1 } },
      execute: async () => {
        calls += 1;
        return { id: 'tx-1' };
      },
    });

    const replay = await executor.execute({
      ownerUserId: 'user-1',
      scope: 'transactions:create',
      idempotencyKey: 'tx-create-0001',
      requestPayload: { description: 'Almoço', nested: { a: 1, b: 2 }, amountCents: 1000 },
      execute: async () => {
        calls += 1;
        return { id: 'tx-2' };
      },
    });

    expect(first).toEqual({ id: 'tx-1' });
    expect(replay).toEqual({ id: 'tx-1' });
    expect(calls).toBe(1);

    expect(hashCanonicalRequestPayload({ a: 1, b: 2 })).toBe(hashCanonicalRequestPayload({ b: 2, a: 1 }));
    expect(hashCanonicalRequestPayload({ at: new Date('2026-06-10T00:00:00.000Z') })).not.toBe(
      hashCanonicalRequestPayload({ at: new Date('2026-06-11T00:00:00.000Z') }),
    );

    await expect(
      executor.execute({
        ownerUserId: 'user-1',
        scope: 'transactions:create',
        idempotencyKey: 'tx-create-0001',
        requestPayload: { amountCents: 2000, description: 'Almoço' },
        execute: async () => ({ id: 'tx-3' }),
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: API_ERROR_CODES.IDEMPOTENCY_KEY_CONFLICT,
    });
  });

  it('expires stored idempotency records after TTL and rejects malformed keys', async () => {
    expect(() => normalizeAndValidateIdempotencyKey('short')).toThrow(ValidationError);
    expect(() => normalizeAndValidateIdempotencyKey('has spaces inside')).toThrow(ValidationError);

    const { executor, advanceMs } = createInMemoryIdempotencyHarness(new Date('2026-06-10T10:00:00.000Z'));
    let calls = 0;

    const first = await executor.execute({
      ownerUserId: 'user-1',
      scope: 'transactions:create',
      idempotencyKey: 'tx-ttl-key-0001',
      requestPayload: { amountCents: 500 },
      execute: async () => {
        calls += 1;
        return { id: `tx-${calls}` };
      },
    });
    expect(first).toEqual({ id: 'tx-1' });

    advanceMs(IDEMPOTENCY_KEY_TTL_MS + 1_000);

    expect(await executor.cleanupExpired()).toBe(1);

    const afterExpiry = await executor.execute({
      ownerUserId: 'user-1',
      scope: 'transactions:create',
      idempotencyKey: 'tx-ttl-key-0001',
      requestPayload: { amountCents: 999 },
      execute: async () => {
        calls += 1;
        return { id: `tx-${calls}` };
      },
    });
    expect(afterExpiry).toEqual({ id: 'tx-2' });
    expect(calls).toBe(2);
  });
});
