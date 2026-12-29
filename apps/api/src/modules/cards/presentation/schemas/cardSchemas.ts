import { CARD_BRANDS } from '@bianchi-finance/shared';
import { z } from 'zod';

export const createCardSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do cartão.').max(100),
  brand: z.enum(CARD_BRANDS).default('other'),
  closingDay: z.number().int().min(1, 'Dia de fechamento inválido.').max(31),
  dueDay: z.number().int().min(1, 'Dia de vencimento inválido.').max(31),
});
export type CreateCardBodyDto = z.infer<typeof createCardSchema>;

export const updateCardSchema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome do cartão.').max(100).optional(),
    brand: z.enum(CARD_BRANDS).optional(),
    closingDay: z.number().int().min(1).max(31).optional(),
    dueDay: z.number().int().min(1).max(31).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
  });
export type UpdateCardBodyDto = z.infer<typeof updateCardSchema>;
