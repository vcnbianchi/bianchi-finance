import {
  IMPORT_BATCH_ITEM_ACTIONS,
  IMPORT_BATCH_ITEM_TYPES,
  IMPORTED_DOCUMENT_TYPES,
  isValidIsoCalendarDate,
} from '@bianchi-finance/shared';
import { z } from 'zod';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';

const uuidSchema = z.string().uuid();

export function parseUuidOrBadRequest(rawId: string, message: string): string {
  const parsed = uuidSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new ValidationError(message, 'INVALID_UUID');
  }
  return parsed.data;
}

export const documentTypeSchema = z.enum(IMPORTED_DOCUMENT_TYPES, {
  error: 'Tipo de documento inválido. Selecione fatura, extrato ou cupom fiscal.',
});

const optionalUuidNullable = z.string().uuid('Identificador inválido.').nullable().optional();

export const createBatchBodySchema = z
  .object({
    defaultFinancialAccountId: optionalUuidNullable,
    defaultCreditCardId: optionalUuidNullable,
  })
  .optional()
  .default({});
export type CreateBatchBodyDto = z.infer<typeof createBatchBodySchema>;

export const updateItemBodySchema = z
  .object({
    type: z
      .enum(IMPORT_BATCH_ITEM_TYPES, {
        error: 'Tipo de lançamento inválido. Escolha receita ou despesa.',
      })
      .optional(),
    description: z
      .string({ error: 'Informe uma descrição válida.' })
      .trim()
      .min(1, 'A descrição é obrigatória.')
      .max(200, 'A descrição pode ter no máximo 200 caracteres.')
      .optional(),
    amountCents: z
      .number({ error: 'Informe um valor numérico válido em centavos.' })
      .int('O valor deve ser um número inteiro em centavos.')
      .positive('O valor deve ser maior que zero.')
      .max(100_000_000_00, 'O valor excede o limite suportado.')
      .optional(),
    occurredOn: z
      .string({ error: 'Informe uma data válida no formato AAAA-MM-DD.' })
      .refine(isValidIsoCalendarDate, {
        message: 'Informe uma data válida no formato AAAA-MM-DD.',
      })
      .optional(),
    financialAccountId: optionalUuidNullable,
    creditCardId: optionalUuidNullable,
    categoryId: optionalUuidNullable,
    action: z
      .enum(IMPORT_BATCH_ITEM_ACTIONS, {
        error: 'Ação inválida. Escolha Importar, Ignorar ou Vincular.',
      })
      .optional(),
    linkedTransactionId: optionalUuidNullable,
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
  });
export type UpdateItemBodyDto = z.infer<typeof updateItemBodySchema>;

export const confirmBatchBodySchema = z.object({
  idempotencyKey: z
    .string({ error: 'Chave de idempotência obrigatória.' })
    .trim()
    .min(8, 'A chave de idempotência deve ter pelo menos 8 caracteres.')
    .max(128, 'A chave de idempotência pode ter no máximo 128 caracteres.'),
});
export type ConfirmBatchBodyDto = z.infer<typeof confirmBatchBodySchema>;
