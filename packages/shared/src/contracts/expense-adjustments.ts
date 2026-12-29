import { z } from 'zod';
import {
  createIsoDateSchema,
  createPositiveCentsSchema,
  currencyCodeSchema,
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
  amountCents: createPositiveCentsSchema({
    requiredError: 'Informe um valor inteiro positivo em centavos.',
    positiveMessage: 'O valor do ajuste deve ser maior que zero.',
  }),
  occurredOn: createIsoDateSchema({
    requiredError: 'Informe a data do ajuste.',
  }),
  financialAccountId: z.uuid('Conta financeira inválida.').nullable().optional(),
  creditCardId: z.uuid('Cartão de crédito inválido.').nullable().optional(),
  statementId: z.uuid('Fatura inválida.').nullable().optional(),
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
