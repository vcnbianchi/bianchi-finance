import { MAX_INSTALLMENTS, MIN_INSTALLMENTS } from '@bianchi-finance/shared';
import { z } from 'zod';
import { isoDateSchema } from '../../../../shared/presentation/schemas/commonSchemas.js';

export const createInstallmentPurchaseSchema = z.object({
  description: z.string().trim().min(1, 'Informe a descrição da compra parcelada.').max(200),
  totalAmountCents: z
    .number()
    .int('O valor total deve ser um número inteiro em centavos.')
    .safe('Valor fora do limite suportado.')
    .positive('O valor total deve ser maior que zero.'),
  totalInstallments: z
    .number()
    .int('O número de parcelas deve ser um número inteiro.')
    .min(MIN_INSTALLMENTS, `O parcelamento exige ao menos ${MIN_INSTALLMENTS} parcelas.`)
    .max(MAX_INSTALLMENTS, `O número máximo de parcelas é ${MAX_INSTALLMENTS}.`),
  purchaseDate: isoDateSchema,
  creditCardId: z.string().uuid('Cartão de crédito inválido.'),
  categoryId: z.string().uuid('Categoria inválida.').nullable().optional(),
});
export type CreateInstallmentPurchaseBodyDto = z.infer<typeof createInstallmentPurchaseSchema>;
