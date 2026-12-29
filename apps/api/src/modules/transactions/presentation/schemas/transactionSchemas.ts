import { TRANSACTION_TYPES, UNCATEGORIZED_CATEGORY_FILTER } from '@bianchi-finance/shared';
import { z } from 'zod';
import { isoDateSchema, optionalUuidOrNull } from '../../../../shared/presentation/schemas/commonSchemas.js';

export const createTransactionSchema = z.object({
  type: z.enum(TRANSACTION_TYPES, { error: 'Tipo de transação inválido.' }),
  description: z.string().trim().min(1, 'Informe a descrição da transação.').max(200),
  amountCents: z
    .number()
    .int('O valor deve ser um número inteiro em centavos.')
    .safe('Valor fora do limite suportado.')
    .positive('O valor da transação deve ser maior que zero.'),
  occurredOn: isoDateSchema,
  financialAccountId: optionalUuidOrNull,
  destinationFinancialAccountId: optionalUuidOrNull,
  creditCardId: optionalUuidOrNull,
  statementId: optionalUuidOrNull,
  categoryId: optionalUuidOrNull,
});
export type CreateTransactionBodyDto = z.infer<typeof createTransactionSchema>;

export const updateTransactionSchema = z
  .object({
    type: z.enum(TRANSACTION_TYPES, { error: 'Tipo de transação inválido.' }).optional(),
    description: z.string().trim().min(1, 'Informe a descrição da transação.').max(200).optional(),
    amountCents: z
      .number()
      .int('O valor deve ser um número inteiro em centavos.')
      .safe('Valor fora do limite suportado.')
      .positive('O valor da transação deve ser maior que zero.')
      .optional(),
    occurredOn: isoDateSchema.optional(),
    financialAccountId: optionalUuidOrNull,
    destinationFinancialAccountId: optionalUuidOrNull,
    creditCardId: optionalUuidOrNull,
    statementId: optionalUuidOrNull,
    categoryId: optionalUuidOrNull,
    expectedVersion: z
      .number({ error: 'Versão esperada inválida.' })
      .int('Versão esperada deve ser um inteiro positivo.')
      .positive('Versão esperada deve ser um inteiro positivo.')
      .optional(),
  })
  .refine(({ expectedVersion: _expectedVersion, ...fields }) => Object.keys(fields).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
  });
export type UpdateTransactionBodyDto = z.infer<typeof updateTransactionSchema>;

export const listTransactionsQuerySchema = z.object({
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
  type: z.enum(TRANSACTION_TYPES).optional(),
  financialAccountId: z.string().uuid('Conta financeira inválida.').optional(),
  creditCardId: z.string().uuid('Cartão de crédito inválido.').optional(),
  statementId: z.string().uuid('Fatura inválida.').optional(),
  categoryId: z.union([z.literal(UNCATEGORIZED_CATEGORY_FILTER), z.string().uuid('Categoria inválida.')]).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListTransactionsQueryDto = z.infer<typeof listTransactionsQuerySchema>;
