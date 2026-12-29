import { z } from 'zod';
import {
  currencyCodeSchema,
  isValidIsoCalendarDate,
  isoDateSchema,
  isoDateTimeSchema,
  safeIntCentsSchema,
  uuidSchema,
} from '../common.js';

export const EXPENSE_ADJUSTMENT_KINDS = ['refund', 'reimbursement'] as const;
export const expenseAdjustmentKindSchema = z.enum(EXPENSE_ADJUSTMENT_KINDS, {
  error: 'Tipo inválido. Escolha Estorno ou Reembolso.',
});
export type ExpenseAdjustmentKind = z.infer<typeof expenseAdjustmentKindSchema>;

export const createExpenseAdjustmentBodySchema = z.object({
  kind: expenseAdjustmentKindSchema,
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
  occurredOn: z.string({ error: 'Informe a data do ajuste.' }).refine(isValidIsoCalendarDate, {
    message: 'Data inválida. Use o formato AAAA-MM-DD.',
  }),
  financialAccountId: z.string().uuid('Conta financeira inválida.').nullable().optional(),
  creditCardId: z.string().uuid('Cartão de crédito inválido.').nullable().optional(),
  statementId: z.string().uuid('Fatura inválida.').nullable().optional(),
});
export type CreateExpenseAdjustmentBodyInput = z.input<typeof createExpenseAdjustmentBodySchema>;
export type CreateExpenseAdjustmentBodyDto = z.output<typeof createExpenseAdjustmentBodySchema>;

export const expenseAdjustmentSchema = z.object({
  id: uuidSchema,
  originalTransactionId: uuidSchema,
  kind: z.enum(EXPENSE_ADJUSTMENT_KINDS),
  description: z.string(),
  amountCents: safeIntCentsSchema,
  currencyCode: currencyCodeSchema,
  occurredOn: isoDateSchema,
  financialAccountId: uuidSchema.nullable(),
  creditCardId: uuidSchema.nullable(),
  statementId: uuidSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type ExpenseAdjustmentDto = z.infer<typeof expenseAdjustmentSchema>;

export const expenseAdjustmentResponseSchema = z.object({
  adjustment: expenseAdjustmentSchema,
});
export type ExpenseAdjustmentResponse = z.infer<typeof expenseAdjustmentResponseSchema>;

export const expenseAdjustmentListResponseSchema = z.object({
  adjustments: z.array(expenseAdjustmentSchema),
});
export type ExpenseAdjustmentListResponse = z.infer<typeof expenseAdjustmentListResponseSchema>;
