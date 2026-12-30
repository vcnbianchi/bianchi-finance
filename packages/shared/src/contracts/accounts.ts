import { z } from 'zod';
import {
  currencyCodeSchema,
  domainMoneyCentsSchema,
  isoDateTimeSchema,
  safeIntCentsSchema,
  uuidSchema,
} from '../common.js';

export const FINANCIAL_ACCOUNT_TYPES = ['checking', 'savings', 'cash', 'digital_wallet'] as const;
export const financialAccountTypeSchema = z.enum(FINANCIAL_ACCOUNT_TYPES, {
  error: 'Tipo de conta inválido.',
});
export type FinancialAccountType = z.infer<typeof financialAccountTypeSchema>;

export const BANK_CODES = [
  'nubank',
  'itau',
  'bradesco',
  'bb',
  'santander',
  'caixa',
  'inter',
  'btg',
  'c6',
  'cash',
  'other',
] as const;
export const bankCodeSchema = z.enum(BANK_CODES);
export type BankCode = z.infer<typeof bankCodeSchema>;

const optionalShortTextSchema = z
  .string()
  .trim()
  .max(20)
  .transform((v) => (v.length === 0 ? null : v))
  .nullable()
  .optional();

export const createAccountBodySchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da conta.').max(100),
  type: financialAccountTypeSchema,
  bankCode: bankCodeSchema.default('other'),
  branchNumber: optionalShortTextSchema,
  accountNumber: optionalShortTextSchema,
  accountDigit: optionalShortTextSchema,
  initialBalanceCents: domainMoneyCentsSchema.default(0),
  currencyCode: currencyCodeSchema.optional(),
});
export type CreateAccountBodyInput = z.input<typeof createAccountBodySchema>;
export type CreateAccountBodyDto = z.output<typeof createAccountBodySchema>;

export const updateAccountBodySchema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome da conta.').max(100).optional(),
    type: z.enum(FINANCIAL_ACCOUNT_TYPES).optional(),
    bankCode: bankCodeSchema.optional(),
    branchNumber: optionalShortTextSchema,
    accountNumber: optionalShortTextSchema,
    accountDigit: optionalShortTextSchema,
    initialBalanceCents: domainMoneyCentsSchema.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
  });
export type UpdateAccountBodyInput = z.input<typeof updateAccountBodySchema>;
export type UpdateAccountBodyDto = z.output<typeof updateAccountBodySchema>;

export const financialAccountSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  type: z.enum(FINANCIAL_ACCOUNT_TYPES),
  bankCode: bankCodeSchema,
  branchNumber: z.string().nullable(),
  accountNumber: z.string().nullable(),
  accountDigit: z.string().nullable(),
  initialBalanceCents: safeIntCentsSchema,
  currentBalanceCents: safeIntCentsSchema,
  currencyCode: currencyCodeSchema,
  archivedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type FinancialAccountDto = z.infer<typeof financialAccountSchema>;

export const accountResponseSchema = z.object({
  account: financialAccountSchema,
});
export type AccountResponse = z.infer<typeof accountResponseSchema>;

export const accountListResponseSchema = z.object({
  accounts: z.array(financialAccountSchema),
});
export type AccountListResponse = z.infer<typeof accountListResponseSchema>;
