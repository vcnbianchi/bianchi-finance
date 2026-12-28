import {
  INVITABLE_PARTICIPANT_ROLES,
  SETTLEMENT_DIRECTIONS,
  SPLIT_RULES,
  VISIBILITY_SCOPES,
  isValidIsoCalendarDate,
} from '@bianchi-finance/shared';
import { z } from 'zod';

export const uuidParamSchema = z.object({
  id: z.string().uuid('Identificador inválido.'),
});

export const shareIdParamSchema = z.object({
  shareId: z.string().uuid('Identificador de convite inválido.'),
});

export const removeParticipantParamsSchema = z.object({
  id: z.string().uuid('Identificador de transação inválido.'),
  shareId: z.string().uuid('Identificador de participante inválido.'),
});

export const settlementIdParamSchema = z.object({
  id: z.string().uuid('Identificador de acerto inválido.'),
});

const positiveCentsSchema = z
  .number({ error: 'Informe um valor inteiro positivo em centavos.' })
  .int('O valor da cota deve ser um número inteiro em centavos.')
  .safe('Valor fora do limite suportado.')
  .positive('Cada cota deve ser maior que zero.');

const optionalBpsSchema = z
  .number({ error: 'Informe um percentual válido.' })
  .int('Percentual inválido.')
  .min(1, 'Percentual mínimo é 0,01%.')
  .max(9999, 'Percentual máximo é 99,99%.')
  .nullable()
  .optional();

export const shareTransactionBodySchema = z.object({
  splitRule: z.enum(SPLIT_RULES, {
    error: 'Regra de divisão inválida. Use igualitária, valor fixo ou percentual.',
  }),
  ownerShareAmountCents: positiveCentsSchema,
  ownerSharePercentageBps: optionalBpsSchema,
  participants: z
    .array(
      z.object({
        email: z.string().trim().email('Informe um e-mail válido para o participante.').max(254),
        role: z.enum(INVITABLE_PARTICIPANT_ROLES, {
          error: 'Papel inválido. Escolha Editor ou Visualizador.',
        }),
        visibilityScope: z
          .enum(VISIBILITY_SCOPES, {
            error: 'Escopo de visibilidade inválido.',
          })
          .optional(),
        shareAmountCents: positiveCentsSchema,
        sharePercentageBps: optionalBpsSchema,
      }),
    )
    .min(1, 'Adicione pelo menos um participante para compartilhar a transação.')
    .max(20, 'Limite máximo de 20 participantes por transação.'),
});

export const updateSharedFieldsBodySchema = z
  .object({
    description: z
      .string({ error: 'Informe uma descrição válida.' })
      .trim()
      .min(1, 'A descrição é obrigatória.')
      .max(200, 'A descrição pode ter no máximo 200 caracteres.')
      .optional(),
    totalAmountCents: positiveCentsSchema.optional(),
    splitRule: z
      .enum(SPLIT_RULES, {
        error: 'Regra de divisão inválida.',
      })
      .optional(),
    shares: z
      .array(
        z.object({
          shareId: z.string().uuid('Identificador de cota inválido.'),
          shareAmountCents: positiveCentsSchema,
          sharePercentageBps: optionalBpsSchema,
        }),
      )
      .min(1, 'Informe ao menos uma cota na divisão.')
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo compartilhado para atualizar.',
  });

export const removeParticipantBodySchema = z
  .object({
    splitRule: z
      .enum(SPLIT_RULES, {
        error: 'Regra de divisão inválida.',
      })
      .optional(),
    shares: z
      .array(
        z.object({
          shareId: z.string().uuid('Identificador de cota inválido.'),
          shareAmountCents: positiveCentsSchema,
          sharePercentageBps: optionalBpsSchema,
        }),
      )
      .min(1, 'Informe as cotas dos participantes restantes.')
      .optional(),
  })
  .optional();

export const cancelSharedBodySchema = z
  .object({
    reason: z
      .string({ error: 'Informe um motivo válido.' })
      .trim()
      .max(500, 'O motivo do cancelamento pode ter no máximo 500 caracteres.')
      .nullable()
      .optional(),
  })
  .optional();

export const updateMyShareBodySchema = z
  .object({
    categoryId: z.string().uuid('Identificador de categoria inválido.').nullable().optional(),
    privateNotes: z
      .string({ error: 'Informe notas válidas.' })
      .max(1000, 'As notas privadas podem ter no máximo 1.000 caracteres.')
      .nullable()
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe categoria ou notas privadas para atualizar.',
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
