import { createHash } from 'node:crypto';
import { API_ERROR_CODES } from '@bianchi-finance/shared';
import { ConflictError, ValidationError } from '../../domain/errors/domainError.js';
import type { Clock } from '../ports/clock.js';
import type { IdempotencyStore } from '../ports/idempotencyStore.js';
import type { UnitOfWork } from '../ports/unitOfWork.js';

export const IDEMPOTENCY_KEY_TTL_MS = 24 * 60 * 60 * 1000;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_.:-]{8,128}$/;

export function normalizeAndValidateIdempotencyKey(rawKey: string | null | undefined): string | null {
  if (rawKey === undefined || rawKey === null) {
    return null;
  }

  const trimmed = rawKey.trim();
  if (!IDEMPOTENCY_KEY_PATTERN.test(trimmed)) {
    throw new ValidationError(
      'Chave de idempotência inválida. Informe entre 8 e 128 caracteres alfanuméricos, hífen, ponto, dois-pontos ou sublinhado.',
      API_ERROR_CODES.INVALID_IDEMPOTENCY_KEY,
    );
  }

  return trimmed;
}

function canonicalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }

  const record = value as Record<string, unknown>;
  const sortedKeys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();

  const normalized: Record<string, unknown> = {};
  for (const key of sortedKeys) {
    normalized[key] = canonicalizeValue(record[key]);
  }
  return normalized;
}

export function hashCanonicalRequestPayload(payload: unknown): string {
  const canonicalJson = JSON.stringify(canonicalizeValue(payload));
  return createHash('sha256').update(canonicalJson).digest('hex');
}

export interface ExecuteIdempotentParams<T> {
  ownerUserId: string;
  scope: string;
  idempotencyKey: string | null | undefined;
  requestPayload: unknown;
  responseStatus?: number;
  execute: () => Promise<T>;
}

export class IdempotencyExecutor {
  constructor(
    private readonly store: IdempotencyStore,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute<T>(params: ExecuteIdempotentParams<T>): Promise<T> {
    const normalizedKey = normalizeAndValidateIdempotencyKey(params.idempotencyKey);
    if (!normalizedKey) {
      return params.execute();
    }

    const requestHash = hashCanonicalRequestPayload(params.requestPayload);
    const responseStatus = params.responseStatus ?? 201;

    return this.unitOfWork.runInTransaction(async () => {
      await this.store.acquireTransactionLock(params.ownerUserId, params.scope, normalizedKey);

      const existing = await this.store.findByKey(params.ownerUserId, params.scope, normalizedKey);
      const now = this.clock.now();

      if (existing) {
        if (existing.expiresAt.getTime() > now.getTime()) {
          if (existing.requestHash !== requestHash) {
            throw new ConflictError(
              'Esta chave de idempotência já foi utilizada com dados diferentes.',
              API_ERROR_CODES.IDEMPOTENCY_KEY_CONFLICT,
            );
          }
          return existing.responseBody as T;
        }
        await this.store.deleteById(existing.id);
      }

      const result = await params.execute();

      await this.store.save({
        ownerUserId: params.ownerUserId,
        scope: params.scope,
        idempotencyKey: normalizedKey,
        requestHash,
        responseStatus,
        responseBody: result,
        createdAt: now,
        expiresAt: new Date(now.getTime() + IDEMPOTENCY_KEY_TTL_MS),
      });

      return result;
    });
  }

  public async cleanupExpired(): Promise<number> {
    return this.unitOfWork.runAsSystem(() => this.store.deleteExpired(this.clock.now()));
  }
}
