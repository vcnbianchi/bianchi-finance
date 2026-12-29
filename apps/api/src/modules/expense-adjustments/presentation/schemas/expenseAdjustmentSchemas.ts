import { EXPENSE_ADJUSTMENT_KINDS, isValidIsoCalendarDate } from '@bianchi-finance/shared';
import { z } from 'zod';

export const createAdjustmentBodySchema = z.object({
  kind: z.enum(EXPENSE_ADJUSTMENT_KINDS, {
    error: 'Tipo inválido. Escolha Estorno ou Reembolso.',
  }),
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
export type CreateAdjustmentBodyDto = z.infer<typeof createAdjustmentBodySchema>;
