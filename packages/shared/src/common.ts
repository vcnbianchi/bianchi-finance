import { z } from 'zod';
import { isValidIanaTimeZone, MAX_MONEY_CENTS, MIN_MONEY_CENTS } from './money.js';

export const IDEMPOTENCY_KEY_HEADER = 'Idempotency-Key' as const;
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

export const uuidSchema = z.uuid('Identificador inválido.');
export const optionalUuidOrNullSchema = z.uuid('Identificador inválido.').nullable().optional();

export const versionSchema = z.number().int().positive();
export const optionalExpectedVersionSchema = z
  .number({ error: 'Versão esperada inválida.' })
  .int('Versão esperada deve ser um inteiro positivo.')
  .positive('Versão esperada deve ser um inteiro positivo.')
  .optional();

export function createIsoDateSchema(options?: { requiredError?: string; invalidMessage?: string }) {
  const base = options?.requiredError ? z.string({ error: options.requiredError }) : z.string();
  return base.refine(isValidIsoCalendarDate, {
    message: options?.invalidMessage ?? 'Data inválida. Use o formato AAAA-MM-DD.',
  });
}

export const isoDateSchema = createIsoDateSchema();

export const isoDateTimeSchema = z.iso.datetime({ offset: true });

export const currencyCodeSchema = z
  .string({ error: 'Informe um código de moeda ISO 4217 válido.' })
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Código de moeda deve seguir o padrão ISO 4217 (3 letras maiúsculas, ex.: BRL, USD, EUR).');

export const timeZoneSchema = z
  .string({ error: 'Informe um fuso horário IANA válido.' })
  .trim()
  .min(1, 'Informe um fuso horário IANA válido.')
  .max(64, 'Fuso horário muito longo.')
  .refine(isValidIanaTimeZone, {
    message: 'Fuso horário IANA inválido (ex.: America/Sao_Paulo, UTC, Europe/Lisbon).',
  });

export const safeIntCentsSchema = z
  .number()
  .int()
  .min(-Number.MAX_SAFE_INTEGER, 'Valor monetário abaixo do limite seguro.')
  .max(Number.MAX_SAFE_INTEGER, 'Valor monetário acima do limite seguro.');

export const domainMoneyCentsSchema = z
  .number({ error: 'Informe um valor numérico válido em centavos.' })
  .int('O valor deve ser um número inteiro em centavos.')
  .min(MIN_MONEY_CENTS, 'O valor está abaixo do limite suportado.')
  .max(MAX_MONEY_CENTS, 'O valor excede o limite suportado.');

export function createPositiveCentsSchema(options?: {
  requiredError?: string;
  intMessage?: string;
  positiveMessage?: string;
  max?: { value: number; message: string };
}) {
  const base = options?.requiredError ? z.number({ error: options.requiredError }) : z.number();
  const maxValue = options?.max ? Math.min(options.max.value, MAX_MONEY_CENTS) : MAX_MONEY_CENTS;
  const maxMessage = options?.max?.message ?? 'O valor excede o limite máximo suportado.';
  return base
    .int(options?.intMessage ?? 'O valor deve ser um número inteiro em centavos.')
    .positive(options?.positiveMessage ?? 'O valor deve ser maior que zero.')
    .max(maxValue, maxMessage);
}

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
