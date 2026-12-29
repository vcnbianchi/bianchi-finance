import { isValidIsoCalendarDate } from '@bianchi-finance/shared';
import { z } from 'zod';
import { NotFoundError, ValidationError, type ErrorCode } from '../../domain/errors/domainError.js';

const uuidSchema = z.string().uuid();

export function parseUuidOrNotFound(rawId: string, message: string, code: ErrorCode): string {
  const parsed = uuidSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new NotFoundError(message, code);
  }
  return parsed.data;
}

export function parseUuidOrBadRequest(rawId: string, message: string): string {
  const parsed = uuidSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new ValidationError(message, 'INVALID_UUID');
  }
  return parsed.data;
}

export const isoDateSchema = z
  .string()
  .refine(isValidIsoCalendarDate, { message: 'Data inválida. Use o formato AAAA-MM-DD.' });

export const optionalUuidOrNull = z.string().uuid('Identificador inválido.').nullable().optional();
