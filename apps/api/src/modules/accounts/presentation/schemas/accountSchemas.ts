import { BANK_CODES, FINANCIAL_ACCOUNT_TYPES } from '@bianchi-finance/shared';
import { z } from 'zod';

const optionalShortText = z
  .string()
  .trim()
  .max(20)
  .transform((v) => (v.length === 0 ? null : v))
  .nullable()
  .optional();

export const createAccountSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da conta.').max(100),
  type: z.enum(FINANCIAL_ACCOUNT_TYPES, {
    error: 'Tipo de conta inválido.',
  }),
  bankCode: z.enum(BANK_CODES).default('other'),
  branchNumber: optionalShortText,
  accountNumber: optionalShortText,
  accountDigit: optionalShortText,
  initialBalanceCents: z.number().int().safe().default(0),
});
export type CreateAccountBodyDto = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome da conta.').max(100).optional(),
    type: z.enum(FINANCIAL_ACCOUNT_TYPES).optional(),
    bankCode: z.enum(BANK_CODES).optional(),
    branchNumber: optionalShortText,
    accountNumber: optionalShortText,
    accountDigit: optionalShortText,
    initialBalanceCents: z.number().int().safe().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
  });
export type UpdateAccountBodyDto = z.infer<typeof updateAccountSchema>;
