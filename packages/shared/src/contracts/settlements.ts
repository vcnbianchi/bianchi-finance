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

export const SETTLEMENT_DIRECTIONS = ['pay', 'receive'] as const;
export const settlementDirectionSchema = z.enum(SETTLEMENT_DIRECTIONS, {
  error: 'Informe se você está pagando ou recebendo o acerto.',
});
export type SettlementDirection = z.infer<typeof settlementDirectionSchema>;

export const createSettlementBodySchema = z.object({
  direction: settlementDirectionSchema,
  counterpartyUserId: z.uuid('Participante inválido.'),
  amountCents: createPositiveCentsSchema({
    requiredError: 'Informe um valor inteiro positivo em centavos.',
    intMessage: 'O valor do acerto deve ser um número inteiro em centavos.',
    positiveMessage: 'O valor do acerto deve ser maior que zero.',
  }),
  settledOn: createIsoDateSchema({
    requiredError: 'Informe a data do acerto.',
    invalidMessage: 'Data do acerto inválida. Use o formato AAAA-MM-DD.',
  }),
  financialAccountId: z.uuid('Conta financeira inválida.').nullable().optional(),
  transactionId: z.uuid('Transação inválida.').nullable().optional(),
  notes: z
    .string({ error: 'Informe observações válidas.' })
    .max(500, 'As observações podem ter no máximo 500 caracteres.')
    .nullable()
    .optional(),
});
export type CreateSettlementBodyInput = z.input<typeof createSettlementBodySchema>;
export type CreateSettlementBodyDto = z.output<typeof createSettlementBodySchema>;

export const updateSettlementAccountBodySchema = z.object({
  financialAccountId: z.uuid('Conta financeira inválida.').nullable(),
});
export type UpdateSettlementAccountBodyInput = z.input<typeof updateSettlementAccountBodySchema>;
export type UpdateSettlementAccountBodyDto = z.output<typeof updateSettlementAccountBodySchema>;

export const participantBalanceSchema = z.object({
  counterpartyUserId: uuidSchema,
  counterpartyName: z.string(),
  /** Positive = counterparty owes actor (receivable); Negative = actor owes counterparty (payable). */
  netBalanceCents: safeIntCentsSchema,
  currencyCode: currencyCodeSchema,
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
  currencyCode: currencyCodeSchema,
  totalReceivableCents: safeIntCentsSchema,
  totalPayableCents: safeIntCentsSchema,
  balances: z.array(participantBalanceSchema),
  settlements: z.array(settlementSchema),
});
export type SharedBalancesResponse = z.infer<typeof sharedBalancesResponseSchema>;
