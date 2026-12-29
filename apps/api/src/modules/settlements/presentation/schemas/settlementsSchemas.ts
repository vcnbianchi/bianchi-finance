import { SETTLEMENT_DIRECTIONS, isValidIsoCalendarDate } from '@bianchi-finance/shared';
import { z } from 'zod';

export const settlementIdParamSchema = z.object({
  id: z.string().uuid('Identificador de acerto inválido.'),
});

export const createSettlementBodySchema = z.object({
  direction: z.enum(SETTLEMENT_DIRECTIONS, {
    error: 'Informe se você está pagando ou recebendo o acerto.',
  }),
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

export const updateSettlementAccountBodySchema = z.object({
  financialAccountId: z.string().uuid('Conta financeira inválida.').nullable(),
});
