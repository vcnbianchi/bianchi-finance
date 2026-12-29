import { isValidIsoCalendarDate } from '@bianchi-finance/shared';
import { z } from 'zod';
import { ERROR_CODES, ValidationError } from '../../domain/errors/domainError.js';

const uuidSchema = z.string().uuid();

export function parseUuidOrBadRequest(rawId: string, message: string = 'Identificador inválido.'): string {
  const parsed = uuidSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new ValidationError(message, ERROR_CODES.INVALID_UUID);
  }
  return parsed.data;
}

export const isoDateSchema = z
  .string()
  .refine(isValidIsoCalendarDate, { message: 'Data inválida. Use o formato AAAA-MM-DD.' });

export const optionalUuidOrNull = z.string().uuid('Identificador inválido.').nullable().optional();

export const optionalExpectedVersionSchema = z
  .number({ error: 'Versão esperada inválida.' })
  .int('Versão esperada deve ser um inteiro positivo.')
  .positive('Versão esperada deve ser um inteiro positivo.')
  .optional();
