import {
  BANK_CODES,
  CARD_BRANDS,
  EXPENSE_ADJUSTMENT_KINDS,
  FINANCIAL_ACCOUNT_TYPES,
  MAX_INSTALLMENTS,
  MIN_INSTALLMENTS,
  TRANSACTION_TYPES,
  UNCATEGORIZED_CATEGORY_FILTER,
  isValidIsoCalendarDate,
} from '@bianchi-finance/shared';
import { z } from 'zod';
import { NotFoundError, type ErrorCode } from '../../../../shared/domain/errors/domainError.js';

const uuidSchema = z.string().uuid();

export function parseUuidOrNotFound(rawId: string, message: string, code: ErrorCode): string {
  const parsed = uuidSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new NotFoundError(message, code);
  }
  return parsed.data;
}

const optionalShortText = z
  .string()
  .trim()
  .max(20)
  .transform((v) => (v.length === 0 ? null : v))
  .nullable()
  .optional();

const isoDateSchema = z
  .string()
  .refine(isValidIsoCalendarDate, { message: 'Data inválida. Use o formato AAAA-MM-DD.' });

const optionalUuidOrNull = z.string().uuid('Identificador inválido.').nullable().optional();

export const createAccountSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da conta.').max(100),
  type: z.enum(FINANCIAL_ACCOUNT_TYPES, {
    error: 'Tipo de conta inválido.',
  }),
  bankCode: z.enum(BANK_CODES).default('other'),
  branchNumber: optionalShortText,
  accountNumber: optionalShortText,
  accountDigit: optionalShortText,
  initialBalanceCents: z.number().int().safe().default(0),
});
export type CreateAccountBodyDto = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome da conta.').max(100).optional(),
    type: z.enum(FINANCIAL_ACCOUNT_TYPES).optional(),
    bankCode: z.enum(BANK_CODES).optional(),
    branchNumber: optionalShortText,
    accountNumber: optionalShortText,
    accountDigit: optionalShortText,
    initialBalanceCents: z.number().int().safe().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
  });
export type UpdateAccountBodyDto = z.infer<typeof updateAccountSchema>;

export const createCardSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do cartão.').max(100),
  brand: z.enum(CARD_BRANDS).default('other'),
  closingDay: z.number().int().min(1, 'Dia de fechamento inválido.').max(31),
  dueDay: z.number().int().min(1, 'Dia de vencimento inválido.').max(31),
});
export type CreateCardBodyDto = z.infer<typeof createCardSchema>;

export const updateCardSchema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome do cartão.').max(100).optional(),
    brand: z.enum(CARD_BRANDS).optional(),
    closingDay: z.number().int().min(1).max(31).optional(),
    dueDay: z.number().int().min(1).max(31).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
  });
export type UpdateCardBodyDto = z.infer<typeof updateCardSchema>;

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da categoria.').max(60),
});
export type CreateCategoryBodyDto = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da categoria.').max(60),
});
export type UpdateCategoryBodyDto = z.infer<typeof updateCategorySchema>;

export const deleteCategoryQuerySchema = z.object({
  replacementCategoryId: z.string().uuid().optional(),
  uncategorize: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export type DeleteCategoryQueryDto = z.infer<typeof deleteCategoryQuerySchema>;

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
  })
  .refine((v) => Object.keys(v).length > 0, {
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
  categoryId: z
    .union([z.literal(UNCATEGORIZED_CATEGORY_FILTER), z.string().uuid('Categoria inválida.')])
    .optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListTransactionsQueryDto = z.infer<typeof listTransactionsQuerySchema>;

export const createInstallmentPurchaseSchema = z.object({
  description: z.string().trim().min(1, 'Informe a descrição da compra parcelada.').max(200),
  totalAmountCents: z
    .number()
    .int('O valor total deve ser um número inteiro em centavos.')
    .safe('Valor fora do limite suportado.')
    .positive('O valor total deve ser maior que zero.'),
  totalInstallments: z
    .number()
    .int('O número de parcelas deve ser um número inteiro.')
    .min(MIN_INSTALLMENTS, `O parcelamento exige ao menos ${MIN_INSTALLMENTS} parcelas.`)
    .max(MAX_INSTALLMENTS, `O número máximo de parcelas é ${MAX_INSTALLMENTS}.`),
  purchaseDate: isoDateSchema,
  creditCardId: z.string().uuid('Cartão de crédito inválido.'),
  categoryId: z.string().uuid('Categoria inválida.').nullable().optional(),
});
export type CreateInstallmentPurchaseBodyDto = z.infer<typeof createInstallmentPurchaseSchema>;

export const createAdjustmentBodySchema = z.object({
  kind: z.enum(EXPENSE_ADJUSTMENT_KINDS, {
    error: 'Tipo inválido. Escolha Estorno ou Reembolso.',
  }),
  description: z
    .string({ error: 'Informe uma descrição para o ajuste.' })
    .trim()
    .min(1, 'Informe uma descrição para o ajuste.')
    .max(200, 'A descrição pode ter no máximo 200 caracteres.'),
  amountCents: z
    .number({ error: 'Informe um valor inteiro positivo em centavos.' })
    .int('O valor deve ser um número inteiro em centavos.')
    .safe('Valor fora do limite suportado.')
    .positive('O valor do ajuste deve ser maior que zero.'),
  occurredOn: z
    .string({ error: 'Informe a data do ajuste.' })
    .refine(isValidIsoCalendarDate, {
      message: 'Data inválida. Use o formato AAAA-MM-DD.',
    }),
  financialAccountId: z.string().uuid('Conta financeira inválida.').nullable().optional(),
  creditCardId: z.string().uuid('Cartão de crédito inválido.').nullable().optional(),
  statementId: z.string().uuid('Fatura inválida.').nullable().optional(),
});
export type CreateAdjustmentBodyDto = z.infer<typeof createAdjustmentBodySchema>;
