import { z } from 'zod';
import { currencyCodeSchema, isoDateSchema, isoDateTimeSchema, safeIntCentsSchema, uuidSchema } from '../common.js';

export const STATEMENT_STATUSES = ['open', 'closed', 'paid'] as const;
export const statementStatusSchema = z.enum(STATEMENT_STATUSES);
export type StatementStatus = z.infer<typeof statementStatusSchema>;

export const statementSchema = z.object({
  id: uuidSchema,
  creditCardId: uuidSchema,
  referenceYear: z.number().int().min(2000).max(2100),
  referenceMonth: z.number().int().min(1).max(12),
  closingDate: isoDateSchema,
  dueDate: isoDateSchema,
  status: statementStatusSchema,
  currencyCode: currencyCodeSchema,
  totalExpensesCents: safeIntCentsSchema,
  refundCreditsCents: safeIntCentsSchema.optional(),
  paidAmountCents: safeIntCentsSchema,
  remainingBalanceCents: safeIntCentsSchema,
  createdAt: isoDateTimeSchema,
});
export type StatementDto = z.infer<typeof statementSchema>;

export const statementListResponseSchema = z.object({
  statements: z.array(statementSchema),
});
export type StatementListResponse = z.infer<typeof statementListResponseSchema>;
