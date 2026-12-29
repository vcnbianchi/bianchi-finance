import { uuidSchema } from '@bianchi-finance/shared';
import { ERROR_CODES, ValidationError } from '../../domain/errors/domainError.js';

export function parseUuidOrBadRequest(rawId: string, message: string = 'Identificador inválido.'): string {
  const parsed = uuidSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new ValidationError(message, ERROR_CODES.INVALID_UUID);
  }
  return parsed.data;
}
