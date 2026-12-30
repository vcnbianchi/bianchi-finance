import { z } from 'zod';
import { currencyCodeSchema, isoDateTimeSchema, uuidSchema } from '../common.js';

export const CARD_BRANDS = ['mastercard', 'visa', 'elo', 'amex', 'hipercard', 'other'] as const;
export const cardBrandSchema = z.enum(CARD_BRANDS);
export type CardBrand = z.infer<typeof cardBrandSchema>;

export const createCardBodySchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome do cartão.').max(100),
  brand: cardBrandSchema.default('other'),
  closingDay: z.number().int().min(1, 'Dia de fechamento inválido.').max(31),
  dueDay: z.number().int().min(1, 'Dia de vencimento inválido.').max(31),
  currencyCode: currencyCodeSchema.optional(),
});
export type CreateCardBodyInput = z.input<typeof createCardBodySchema>;
export type CreateCardBodyDto = z.output<typeof createCardBodySchema>;

export const updateCardBodySchema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome do cartão.').max(100).optional(),
    brand: cardBrandSchema.optional(),
    closingDay: z.number().int().min(1).max(31).optional(),
    dueDay: z.number().int().min(1).max(31).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
  });
export type UpdateCardBodyInput = z.input<typeof updateCardBodySchema>;
export type UpdateCardBodyDto = z.output<typeof updateCardBodySchema>;

export const creditCardSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  brand: cardBrandSchema,
  closingDay: z.number().int().min(1).max(31),
  dueDay: z.number().int().min(1).max(31),
  currencyCode: currencyCodeSchema,
  archivedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type CreditCardDto = z.infer<typeof creditCardSchema>;

export const cardResponseSchema = z.object({
  creditCard: creditCardSchema,
});
export type CardResponse = z.infer<typeof cardResponseSchema>;

export const cardListResponseSchema = z.object({
  creditCards: z.array(creditCardSchema),
});
export type CardListResponse = z.infer<typeof cardListResponseSchema>;
