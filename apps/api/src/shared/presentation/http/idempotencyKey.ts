import { API_ERROR_CODES } from '@bianchi-finance/shared';
import type { FastifyRequest } from 'fastify';
import { normalizeAndValidateIdempotencyKey } from '../../application/services/idempotencyExecutor.js';
import { ValidationError } from '../../domain/errors/domainError.js';

export function extractOptionalIdempotencyKey(request: FastifyRequest): string | null {
  const rawHeader = request.headers['idempotency-key'];
  if (rawHeader === undefined) {
    return null;
  }
  if (Array.isArray(rawHeader)) {
    throw new ValidationError(
      'Informe apenas um cabeçalho Idempotency-Key por requisição.',
      API_ERROR_CODES.INVALID_IDEMPOTENCY_KEY,
    );
  }
  return normalizeAndValidateIdempotencyKey(rawHeader);
}
