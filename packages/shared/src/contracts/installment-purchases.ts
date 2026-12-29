import { z } from 'zod';
import {
  MAX_INSTALLMENTS,
  MIN_INSTALLMENTS,
  currencyCodeSchema,
  isoDateSchema,
  isoDateTimeSchema,
  safeIntCentsSchema,
  uuidSchema,
} from '../common.js';
import { statementStatusSchema } from './statements.js';

export const createInstallmentPurchaseBodySchema = z.object({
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
export type CreateInstallmentPurchaseBodyInput = z.input<typeof createInstallmentPurchaseBodySchema>;
export type CreateInstallmentPurchaseBodyDto = z.output<typeof createInstallmentPurchaseBodySchema>;

export const installmentPurchaseSchema = z.object({
  id: uuidSchema,
  creditCardId: uuidSchema,
  categoryId: uuidSchema.nullable(),
  description: z.string(),
  totalAmountCents: safeIntCentsSchema,
  totalInstallments: z.number().int().min(MIN_INSTALLMENTS).max(MAX_INSTALLMENTS),
  currencyCode: currencyCodeSchema,
  purchaseDate: isoDateSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type InstallmentPurchaseDto = z.infer<typeof installmentPurchaseSchema>;

export const installmentItemSchema = z.object({
  transactionId: uuidSchema,
  installmentNumber: z.number().int().positive(),
  totalInstallments: z.number().int().min(MIN_INSTALLMENTS).max(MAX_INSTALLMENTS),
  amountCents: safeIntCentsSchema,
  occurredOn: isoDateSchema,
  statementId: uuidSchema,
  referenceYear: z.number().int().min(2000).max(2100),
  referenceMonth: z.number().int().min(1).max(12),
  closingDate: isoDateSchema,
  dueDate: isoDateSchema,
  statementStatus: statementStatusSchema,
});
export type InstallmentItemDto = z.infer<typeof installmentItemSchema>;

export const installmentPurchaseDetailResponseSchema = z.object({
  installmentPurchase: installmentPurchaseSchema,
  installments: z.array(installmentItemSchema),
});
export type InstallmentPurchaseDetailResponse = z.infer<typeof installmentPurchaseDetailResponseSchema>;
