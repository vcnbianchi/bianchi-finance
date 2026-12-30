import { z } from 'zod';
import { currencyCodeSchema, isoDateSchema, safeIntCentsSchema, uuidSchema } from '../common.js';
import { BANK_CODES, FINANCIAL_ACCOUNT_TYPES } from './accounts.js';
import { CARD_BRANDS } from './cards.js';
import { participantBalanceSchema } from './settlements.js';
import { statementStatusSchema } from './statements.js';

export const dashboardQuerySchema = z
  .object({
    year: z.coerce
      .number({ error: 'Ano de referência inválido.' })
      .int('Ano de referência inválido.')
      .min(2000, 'Ano de referência inválido.')
      .max(2100, 'Ano de referência inválido.')
      .optional(),
    month: z.coerce
      .number({ error: 'Mês de referência inválido.' })
      .int('Mês de referência inválido.')
      .min(1, 'Mês de referência inválido.')
      .max(12, 'Mês de referência inválido.')
      .optional(),
  })
  .refine((v) => (v.year === undefined) === (v.month === undefined), {
    message: 'Informe o ano e o mês de referência juntos.',
  });
export type DashboardQueryInput = z.input<typeof dashboardQuerySchema>;
export type DashboardQueryDto = z.output<typeof dashboardQuerySchema>;

export const dashboardAccountBalanceSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  type: z.enum(FINANCIAL_ACCOUNT_TYPES),
  bankCode: z.enum(BANK_CODES),
  initialBalanceCents: safeIntCentsSchema,
  currentBalanceCents: safeIntCentsSchema,
  currencyCode: currencyCodeSchema,
});
export type DashboardAccountBalanceDto = z.infer<typeof dashboardAccountBalanceSchema>;

export const dashboardMonthlySummarySchema = z.object({
  totalIncomeCents: safeIntCentsSchema,
  totalExpenseCents: safeIntCentsSchema,
  netBalanceCents: safeIntCentsSchema,
});
export type DashboardMonthlySummaryDto = z.infer<typeof dashboardMonthlySummarySchema>;

export const dashboardCategoryExpenseSchema = z.object({
  categoryId: uuidSchema.nullable(),
  categoryName: z.string(),
  totalExpenseCents: safeIntCentsSchema,
  transactionCount: z.number().int().min(0),
});
export type DashboardCategoryExpenseDto = z.infer<typeof dashboardCategoryExpenseSchema>;

export const dashboardStatementSummarySchema = z.object({
  statementId: uuidSchema,
  creditCardId: uuidSchema,
  creditCardName: z.string(),
  creditCardBrand: z.enum(CARD_BRANDS),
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
});
export type DashboardStatementSummaryDto = z.infer<typeof dashboardStatementSummarySchema>;

export const dashboardResponseSchema = z.object({
  referenceYear: z.number().int().min(2000).max(2100),
  referenceMonth: z.number().int().min(1).max(12),
  currencyCode: currencyCodeSchema,
  consolidatedBalanceCents: safeIntCentsSchema,
  accounts: z.array(dashboardAccountBalanceSchema),
  monthlySummary: dashboardMonthlySummarySchema,
  expensesByCategory: z.array(dashboardCategoryExpenseSchema),
  statements: z.array(dashboardStatementSummarySchema),
  totalStatementsExpensesCents: safeIntCentsSchema,
  totalStatementsRemainingCents: safeIntCentsSchema,
  participantBalances: z.array(participantBalanceSchema),
  totalReceivableCents: safeIntCentsSchema,
  totalPayableCents: safeIntCentsSchema,
});
export type DashboardResponse = z.infer<typeof dashboardResponseSchema>;
