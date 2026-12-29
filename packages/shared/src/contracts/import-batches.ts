import { z } from 'zod';
import {
  isValidIsoCalendarDate,
  isoDateSchema,
  isoDateTimeSchema,
  optionalUuidOrNullSchema,
  safeIntCentsSchema,
  uuidSchema,
} from '../common.js';
import { IMPORTED_DOCUMENT_TYPES } from './imported-documents.js';

export const IMPORT_BATCH_STATUSES = ['processing', 'ready_for_review', 'confirmed', 'cancelled', 'failed'] as const;
export const importBatchStatusSchema = z.enum(IMPORT_BATCH_STATUSES);
export type ImportBatchStatus = z.infer<typeof importBatchStatusSchema>;

export const IMPORT_BATCH_ITEM_ACTIONS = ['import', 'ignore', 'link'] as const;
export const importBatchItemActionSchema = z.enum(IMPORT_BATCH_ITEM_ACTIONS, {
  error: 'Ação inválida. Escolha Importar, Ignorar ou Vincular.',
});
export type ImportBatchItemAction = z.infer<typeof importBatchItemActionSchema>;

export const IMPORT_BATCH_ITEM_TYPES = ['income', 'expense'] as const;
export const importBatchItemTypeSchema = z.enum(IMPORT_BATCH_ITEM_TYPES, {
  error: 'Tipo de lançamento inválido. Escolha receita ou despesa.',
});
export type ImportBatchItemType = z.infer<typeof importBatchItemTypeSchema>;

export const createImportBatchBodySchema = z
  .object({
    defaultFinancialAccountId: optionalUuidOrNullSchema,
    defaultCreditCardId: optionalUuidOrNullSchema,
  })
  .optional()
  .default({});
export type CreateImportBatchBodyInput = z.input<typeof createImportBatchBodySchema>;
export type CreateImportBatchBodyDto = z.output<typeof createImportBatchBodySchema>;

export const updateImportBatchItemBodySchema = z
  .object({
    type: importBatchItemTypeSchema.optional(),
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
    financialAccountId: optionalUuidOrNullSchema,
    creditCardId: optionalUuidOrNullSchema,
    categoryId: optionalUuidOrNullSchema,
    action: importBatchItemActionSchema.optional(),
    linkedTransactionId: optionalUuidOrNullSchema,
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
  });
export type UpdateImportBatchItemBodyInput = z.input<typeof updateImportBatchItemBodySchema>;
export type UpdateImportBatchItemBodyDto = z.output<typeof updateImportBatchItemBodySchema>;

export const confirmImportBatchBodySchema = z.object({
  idempotencyKey: z
    .string({ error: 'Chave de idempotência obrigatória.' })
    .trim()
    .min(8, 'A chave de idempotência deve ter pelo menos 8 caracteres.')
    .max(128, 'A chave de idempotência pode ter no máximo 128 caracteres.'),
});
export type ConfirmImportBatchBodyInput = z.input<typeof confirmImportBatchBodySchema>;
export type ConfirmImportBatchBodyDto = z.output<typeof confirmImportBatchBodySchema>;

export const duplicateCandidateTransactionSchema = z.object({
  id: uuidSchema,
  type: z.enum(IMPORT_BATCH_ITEM_TYPES),
  description: z.string(),
  amountCents: safeIntCentsSchema,
  occurredOn: isoDateSchema,
  financialAccountId: uuidSchema.nullable(),
  creditCardId: uuidSchema.nullable(),
});
export type DuplicateCandidateTransactionDto = z.infer<typeof duplicateCandidateTransactionSchema>;

export const importBatchItemSchema = z.object({
  id: uuidSchema,
  importBatchId: uuidSchema,
  lineOrder: z.number().int().min(0),
  type: z.enum(IMPORT_BATCH_ITEM_TYPES),
  description: z.string(),
  amountCents: safeIntCentsSchema,
  occurredOn: isoDateSchema,
  financialAccountId: uuidSchema.nullable(),
  creditCardId: uuidSchema.nullable(),
  categoryId: uuidSchema.nullable(),
  possibleDuplicate: z.boolean(),
  candidateTransactionId: uuidSchema.nullable(),
  candidateTransaction: duplicateCandidateTransactionSchema.nullable(),
  action: z.enum(IMPORT_BATCH_ITEM_ACTIONS),
  linkedTransactionId: uuidSchema.nullable(),
  createdTransactionId: uuidSchema.nullable(),
});
export type ImportBatchItemDto = z.infer<typeof importBatchItemSchema>;

export const importBatchItemResponseSchema = z.object({
  item: importBatchItemSchema,
});
export type ImportBatchItemResponse = z.infer<typeof importBatchItemResponseSchema>;

export const importBatchSummarySchema = z.object({
  id: uuidSchema,
  importedDocumentId: uuidSchema,
  documentFilename: z.string(),
  documentType: z.enum(IMPORTED_DOCUMENT_TYPES),
  documentDeletedAt: isoDateTimeSchema.nullable(),
  status: importBatchStatusSchema,
  isDuplicateDocument: z.boolean(),
  duplicateOfDocumentId: uuidSchema.nullable(),
  defaultFinancialAccountId: uuidSchema.nullable(),
  defaultCreditCardId: uuidSchema.nullable(),
  errorMessage: z.string().nullable(),
  warnings: z.array(z.string()),
  totalItemsCount: z.number().int().min(0),
  possibleDuplicatesCount: z.number().int().min(0),
  confirmedAt: isoDateTimeSchema.nullable(),
  cancelledAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type ImportBatchSummaryDto = z.infer<typeof importBatchSummarySchema>;

export const importBatchSummaryResponseSchema = z.object({
  batch: importBatchSummarySchema,
});
export type ImportBatchSummaryResponse = z.infer<typeof importBatchSummaryResponseSchema>;

export const importBatchListResponseSchema = z.object({
  batches: z.array(importBatchSummarySchema),
});
export type ImportBatchListResponse = z.infer<typeof importBatchListResponseSchema>;

export const importBatchDetailResponseSchema = z.object({
  batch: importBatchSummarySchema,
  items: z.array(importBatchItemSchema),
});
export type ImportBatchDetailDto = z.infer<typeof importBatchDetailResponseSchema>;

export const confirmImportBatchResponseSchema = z.object({
  batch: importBatchSummarySchema,
  importedCount: z.number().int().min(0),
  linkedCount: z.number().int().min(0),
  ignoredCount: z.number().int().min(0),
  alreadyConfirmed: z.boolean(),
});
export type ConfirmImportBatchResponse = z.infer<typeof confirmImportBatchResponseSchema>;
