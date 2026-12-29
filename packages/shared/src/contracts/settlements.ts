import { z } from 'zod';
import {
  currencyCodeSchema,
  isValidIsoCalendarDate,
  isoDateSchema,
  isoDateTimeSchema,
  safeIntCentsSchema,
  uuidSchema,
} from '../common.js';

export const SETTLEMENT_DIRECTIONS = ['pay', 'receive'] as const;
export const settlementDirectionSchema = z.enum(SETTLEMENT_DIRECTIONS, {
  error: 'Informe se você está pagando ou recebendo o acerto.',
});
export type SettlementDirection = z.infer<typeof settlementDirectionSchema>;

export const createSettlementBodySchema = z.object({
  direction: settlementDirectionSchema,
  counterpartyUserId: z.string().uuid('Participante inválido.'),
  amountCents: z
    .number({ error: 'Informe um valor inteiro positivo em centavos.' })
    .int('O valor do acerto deve ser um número inteiro em centavos.')
    .safe('Valor fora do limite suportado.')
    .positive('O valor do acerto deve ser maior que zero.'),
  settledOn: z.string({ error: 'Informe a data do acerto.' }).refine(isValidIsoCalendarDate, {
    message: 'Data do acerto inválida. Use o formato AAAA-MM-DD.',
  }),
  financialAccountId: z.string().uuid('Conta financeira inválida.').nullable().optional(),
  transactionId: z.string().uuid('Transação inválida.').nullable().optional(),
  notes: z
    .string({ error: 'Informe observações válidas.' })
    .max(500, 'As observações podem ter no máximo 500 caracteres.')
    .nullable()
    .optional(),
});
export type CreateSettlementBodyInput = z.input<typeof createSettlementBodySchema>;
export type CreateSettlementBodyDto = z.output<typeof createSettlementBodySchema>;

export const updateSettlementAccountBodySchema = z.object({
  financialAccountId: z.string().uuid('Conta financeira inválida.').nullable(),
});
export type UpdateSettlementAccountBodyInput = z.input<typeof updateSettlementAccountBodySchema>;
export type UpdateSettlementAccountBodyDto = z.output<typeof updateSettlementAccountBodySchema>;

export const participantBalanceSchema = z.object({
  counterpartyUserId: uuidSchema,
  counterpartyName: z.string(),
  /** Positive = counterparty owes actor (receivable); Negative = actor owes counterparty (payable). */
  netBalanceCents: safeIntCentsSchema,
});
export type ParticipantBalanceDto = z.infer<typeof participantBalanceSchema>;

export const settlementSchema = z.object({
  id: uuidSchema,
  direction: z.enum(SETTLEMENT_DIRECTIONS),
  counterpartyUserId: uuidSchema.nullable(),
  counterpartyName: z.string(),
  transactionId: uuidSchema.nullable(),
  amountCents: safeIntCentsSchema,
  currencyCode: currencyCodeSchema,
  /** Strictly projected for the authenticated actor; never reveals the other party's account (SEC-03/SEC-04). */
  myFinancialAccountId: uuidSchema.nullable(),
  settledOn: isoDateSchema,
  notes: z.string().nullable(),
  createdAt: isoDateTimeSchema,
});
export type SettlementDto = z.infer<typeof settlementSchema>;

export const settlementResponseSchema = z.object({
  settlement: settlementSchema,
});
export type SettlementResponse = z.infer<typeof settlementResponseSchema>;

export const createSettlementResponseSchema = z.object({
  settlement: settlementSchema,
  balances: z.array(participantBalanceSchema),
});
export type CreateSettlementResponse = z.infer<typeof createSettlementResponseSchema>;

export const sharedBalancesResponseSchema = z.object({
  totalReceivableCents: safeIntCentsSchema,
  totalPayableCents: safeIntCentsSchema,
  balances: z.array(participantBalanceSchema),
  settlements: z.array(settlementSchema),
});
export type SharedBalancesResponse = z.infer<typeof sharedBalancesResponseSchema>;
