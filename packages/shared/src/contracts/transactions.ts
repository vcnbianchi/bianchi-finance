import { z } from 'zod';
import {
  createPositiveCentsSchema,
  currencyCodeSchema,
  isoDateSchema,
  isoDateTimeSchema,
  optionalExpectedVersionSchema,
  optionalUuidOrNullSchema,
  paginationSchema,
  safeIntCentsSchema,
  splitRuleSchema,
  uuidSchema,
  versionSchema,
} from '../common.js';
import { UNCATEGORIZED_CATEGORY_FILTER } from './categories.js';

export const TRANSACTION_TYPES = ['income', 'expense', 'transfer', 'statement_payment'] as const;
export const transactionTypeSchema = z.enum(TRANSACTION_TYPES, {
  error: 'Tipo de transação inválido.',
});
export type TransactionType = z.infer<typeof transactionTypeSchema>;

const transactionAmountCentsSchema = createPositiveCentsSchema({
  positiveMessage: 'O valor da transação deve ser maior que zero.',
});

export const createTransactionBodySchema = z.object({
  type: transactionTypeSchema,
  description: z.string().trim().min(1, 'Informe a descrição da transação.').max(200),
  amountCents: transactionAmountCentsSchema,
  occurredOn: isoDateSchema,
  financialAccountId: optionalUuidOrNullSchema,
  destinationFinancialAccountId: optionalUuidOrNullSchema,
  creditCardId: optionalUuidOrNullSchema,
  statementId: optionalUuidOrNullSchema,
  categoryId: optionalUuidOrNullSchema,
});
export type CreateTransactionBodyInput = z.input<typeof createTransactionBodySchema>;
export type CreateTransactionBodyDto = z.output<typeof createTransactionBodySchema>;

export const updateTransactionBodySchema = z
  .object({
    type: transactionTypeSchema.optional(),
    description: z.string().trim().min(1, 'Informe a descrição da transação.').max(200).optional(),
    amountCents: transactionAmountCentsSchema.optional(),
    occurredOn: isoDateSchema.optional(),
    financialAccountId: optionalUuidOrNullSchema,
    destinationFinancialAccountId: optionalUuidOrNullSchema,
    creditCardId: optionalUuidOrNullSchema,
    statementId: optionalUuidOrNullSchema,
    categoryId: optionalUuidOrNullSchema,
    expectedVersion: optionalExpectedVersionSchema,
  })
  .refine(({ expectedVersion: _expectedVersion, ...fields }) => Object.keys(fields).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
  });
export type UpdateTransactionBodyInput = z.input<typeof updateTransactionBodySchema>;
export type UpdateTransactionBodyDto = z.output<typeof updateTransactionBodySchema>;

export const listTransactionsQuerySchema = z.object({
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
  type: z.enum(TRANSACTION_TYPES).optional(),
  financialAccountId: z.uuid('Conta financeira inválida.').optional(),
  creditCardId: z.uuid('Cartão de crédito inválido.').optional(),
  statementId: z.uuid('Fatura inválida.').optional(),
  categoryId: z.union([z.literal(UNCATEGORIZED_CATEGORY_FILTER), z.uuid('Categoria inválida.')]).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListTransactionsQueryInput = z.input<typeof listTransactionsQuerySchema>;
export type ListTransactionsQueryDto = z.output<typeof listTransactionsQuerySchema>;

export const transactionSchema = z.object({
  id: uuidSchema,
  type: z.enum(TRANSACTION_TYPES),
  description: z.string(),
  amountCents: safeIntCentsSchema,
  refundedAmountCents: safeIntCentsSchema.optional(),
  reimbursedAmountCents: safeIntCentsSchema.optional(),
  netAmountCents: safeIntCentsSchema.optional(),
  currencyCode: currencyCodeSchema,
  occurredOn: isoDateSchema,
  financialAccountId: uuidSchema.nullable(),
  destinationFinancialAccountId: uuidSchema.nullable(),
  creditCardId: uuidSchema.nullable(),
  statementId: uuidSchema.nullable(),
  categoryId: uuidSchema.nullable(),
  installmentPurchaseId: uuidSchema.nullable(),
  installmentNumber: z.number().int().positive().nullable(),
  totalInstallments: z.number().int().positive().nullable(),
  importedDocumentId: uuidSchema.nullable(),
  splitRule: splitRuleSchema.nullable(),
  version: versionSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type TransactionDto = z.infer<typeof transactionSchema>;

export const transactionResponseSchema = z.object({
  transaction: transactionSchema,
});
export type TransactionResponse = z.infer<typeof transactionResponseSchema>;

export const transactionSummarySchema = z.object({
  currencyCode: currencyCodeSchema,
  totalIncomeCents: safeIntCentsSchema,
  totalExpenseCents: safeIntCentsSchema,
  netBalanceCents: safeIntCentsSchema,
  totalTransfersCents: safeIntCentsSchema,
  totalStatementPaymentsCents: safeIntCentsSchema,
});
export type TransactionSummaryDto = z.infer<typeof transactionSummarySchema>;

export const transactionListResponseSchema = z.object({
  transactions: z.array(transactionSchema),
  pagination: paginationSchema,
  summary: transactionSummarySchema,
});
export type TransactionListResponse = z.infer<typeof transactionListResponseSchema>;
