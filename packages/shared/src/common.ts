import { z } from 'zod';

export const DEFAULT_CURRENCY_CODE = 'BRL' as const;
export const DEFAULT_LOCALE = 'pt-BR' as const;
export const DEFAULT_TIMEZONE = 'America/Sao_Paulo' as const;
export const ANONYMIZED_USER_LABEL = 'Usuário removido' as const;
export const ANONYMIZED_EMAIL_DOMAIN = '@anonymized.local' as const;

export function isAnonymizedPlaceholderEmail(email: string): boolean {
  return email.endsWith(ANONYMIZED_EMAIL_DOMAIN);
}

export const PASSWORD_MIN_LENGTH = 10 as const;
export const MIN_INSTALLMENTS = 2 as const;
export const MAX_INSTALLMENTS = 120 as const;
export const MAX_IMPORTED_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;

export const DEFAULT_CATEGORY_NAMES = [
  'Alimentação',
  'Moradia',
  'Transporte',
  'Saúde',
  'Educação',
  'Lazer',
  'Salário',
  'Outras receitas',
] as const;

/**
 * Validates that a string is a real ISO calendar date ("YYYY-MM-DD") between 2000 and 2100.
 */
export function isValidIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export const uuidSchema = z.string().uuid('Identificador inválido.');
export const optionalUuidOrNullSchema = z.string().uuid('Identificador inválido.').nullable().optional();

export const isoDateSchema = z
  .string()
  .refine(isValidIsoCalendarDate, { message: 'Data inválida. Use o formato AAAA-MM-DD.' });

export const isoDateTimeSchema = z.string().min(1);

export const currencyCodeSchema = z.string().min(1);

export const safeIntCentsSchema = z.number().int().safe();

export const positiveCentsSchema = z
  .number({ error: 'Informe um valor inteiro positivo em centavos.' })
  .int('O valor deve ser um número inteiro em centavos.')
  .safe('Valor fora do limite suportado.')
  .positive('O valor deve ser maior que zero.');

export const optionalBpsSchema = z
  .number({ error: 'Informe um percentual válido.' })
  .int('Percentual inválido.')
  .min(1, 'Percentual mínimo é 0,01%.')
  .max(9999, 'Percentual máximo é 99,99%.')
  .nullable()
  .optional();

export const yearMonthSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
});
export type YearMonth = z.infer<typeof yearMonthSchema>;

export const paginationSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  totalItems: z.number().int().min(0),
  totalPages: z.number().int().min(1),
});
export type PaginationDto = z.infer<typeof paginationSchema>;

export const SPLIT_RULES = ['equal', 'fixed_amount', 'percentage'] as const;
export const splitRuleSchema = z.enum(SPLIT_RULES, {
  error: 'Regra de divisão inválida.',
});
export type SplitRule = z.infer<typeof splitRuleSchema>;

/**
 * Minimal structural schema interface so consumers (such as apps/web) can validate
 * payloads with Zod schemas exported by @bianchi-finance/shared without depending directly on zod.
 */
export interface ContractSchema<TOutput = unknown> {
  safeParse(
    data: unknown,
  ):
    | { success: true; data: TOutput }
    | { success: false; error: { issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }> } };
}
