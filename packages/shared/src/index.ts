export const DEFAULT_CURRENCY_CODE = 'BRL' as const;
export const DEFAULT_LOCALE = 'pt-BR' as const;
export const PASSWORD_MIN_LENGTH = 10 as const;
export const MIN_INSTALLMENTS = 2 as const;
export const MAX_INSTALLMENTS = 120 as const;

export type ServiceStatus = 'ok' | 'degraded';
export type DependencyStatus = 'up' | 'down';

export interface HealthResponse {
  status: ServiceStatus;
  service: 'bianchi-finance-api';
  timestamp: string;
  dependencies: {
    database: DependencyStatus;
  };
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
}

export interface AuthSessionResponse {
  user: AuthUser;
  csrfToken: string;
}

export const FINANCIAL_ACCOUNT_TYPES = [
  'checking',
  'savings',
  'cash',
  'digital_wallet',
] as const;

export type FinancialAccountType = (typeof FINANCIAL_ACCOUNT_TYPES)[number];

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

export type BankCode = (typeof BANK_CODES)[number];

export const BANK_LABELS: Record<BankCode, string> = {
  nubank: 'Nubank',
  itau: 'Itaú Unibanco',
  bradesco: 'Bradesco',
  bb: 'Banco do Brasil',
  santander: 'Santander',
  caixa: 'Caixa Econômica',
  inter: 'Banco Inter',
  btg: 'BTG Pactual',
  c6: 'C6 Bank',
  cash: 'Dinheiro em espécie',
  other: 'Outro banco / instituição',
};

export const CARD_BRANDS = [
  'mastercard',
  'visa',
  'elo',
  'amex',
  'hipercard',
  'other',
] as const;

export type CardBrand = (typeof CARD_BRANDS)[number];

export const CARD_BRAND_LABELS: Record<CardBrand, string> = {
  mastercard: 'Mastercard',
  visa: 'Visa',
  elo: 'Elo',
  amex: 'American Express',
  hipercard: 'Hipercard',
  other: 'Outra bandeira',
};

export interface FinancialAccountDto {
  id: string;
  name: string;
  type: FinancialAccountType;
  bankCode: BankCode;
  branchNumber: string | null;
  accountNumber: string | null;
  accountDigit: string | null;
  initialBalanceCents: number;
  currentBalanceCents: number;
  currencyCode: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreditCardDto {
  id: string;
  name: string;
  brand: CardBrand;
  closingDay: number;
  dueDay: number;
  currencyCode: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type StatementStatus = 'open' | 'closed' | 'paid';

export interface StatementDto {
  id: string;
  creditCardId: string;
  referenceYear: number;
  referenceMonth: number;
  closingDate: string;
  dueDate: string;
  status: StatementStatus;
  totalExpensesCents: number;
  paidAmountCents: number;
  remainingBalanceCents: number;
  createdAt: string;
}

export interface CategoryDto {
  id: string;
  name: string;
  isDefault: boolean;
  transactionCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const TRANSACTION_TYPES = [
  'income',
  'expense',
  'transfer',
  'statement_payment',
] as const;

export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const UNCATEGORIZED_CATEGORY_FILTER = 'uncategorized' as const;
export type CategoryFilter = typeof UNCATEGORIZED_CATEGORY_FILTER | (string & {});

export interface TransactionDto {
  id: string;
  type: TransactionType;
  description: string;
  amountCents: number;
  currencyCode: string;
  occurredOn: string;
  financialAccountId: string | null;
  destinationFinancialAccountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
  categoryId: string | null;
  installmentPurchaseId: string | null;
  installmentNumber: number | null;
  totalInstallments: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface InstallmentPurchaseDto {
  id: string;
  creditCardId: string;
  categoryId: string | null;
  description: string;
  totalAmountCents: number;
  totalInstallments: number;
  currencyCode: string;
  purchaseDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface InstallmentItemDto {
  transactionId: string;
  installmentNumber: number;
  totalInstallments: number;
  amountCents: number;
  occurredOn: string;
  statementId: string;
  referenceYear: number;
  referenceMonth: number;
  closingDate: string;
  dueDate: string;
  statementStatus: StatementStatus;
}

export interface InstallmentPurchaseDetailResponse {
  installmentPurchase: InstallmentPurchaseDto;
  installments: InstallmentItemDto[];
}

export interface TransactionSummaryDto {
  totalIncomeCents: number;
  totalExpenseCents: number;
  netBalanceCents: number;
  totalTransfersCents: number;
  totalStatementPaymentsCents: number;
}

export interface PaginationDto {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface TransactionListResponse {
  transactions: TransactionDto[];
  pagination: PaginationDto;
  summary: TransactionSummaryDto;
}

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

export function formatCentsBrl(cents: number): string {
  return new Intl.NumberFormat(DEFAULT_LOCALE, {
    style: 'currency',
    currency: DEFAULT_CURRENCY_CODE,
  }).format(cents / 100);
}

/**
 * Masks raw typed input as Brazilian BRL currency with thousands separator (e.g. "250000" -> "R$ 2.500,00").
 */
export function maskBrlCurrencyInput(rawValue: string): { formatted: string; cents: number } {
  const isNegative = rawValue.includes('-');
  const digitsOnly = rawValue.replace(/\D/g, '');
  const numericCents = digitsOnly ? Number(digitsOnly) : 0;
  const safeCents = Number.isSafeInteger(numericCents) ? numericCents : 0;
  const signedCents = isNegative && safeCents > 0 ? -safeCents : safeCents;

  return {
    formatted: formatCentsBrl(signedCents),
    cents: signedCents,
  };
}

/**
 * Parses a pt-BR or decimal currency string (e.g. "1.234,56", "1234.56", "-50,00")
 * into integer cents without floating-point drift. Returns null if invalid.
 */
export function parseBrlInputToCents(raw: string): number | null {
  const cleaned = raw.replace(/R\$/gi, '').replace(/\s+/g, '').trim();
  if (!cleaned) return null;

  const isNegative = cleaned.startsWith('-');
  const unsigned = cleaned.replace(/^[+-]/, '');
  if (!unsigned) return null;

  let normalized = unsigned;
  if (unsigned.includes(',')) {
    if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(unsigned)) {
      return null;
    }
    normalized = unsigned.replace(/\./g, '').replace(',', '.');
  } else if (!/^\d+(\.\d{1,2})?$/.test(unsigned)) {
    return null;
  }

  const [wholePart, fracPart = ''] = normalized.split('.');
  if (!wholePart) return null;

  const paddedFrac = fracPart.padEnd(2, '0');
  const cents = Number(wholePart) * 100 + Number(paddedFrac);
  if (!Number.isSafeInteger(cents)) return null;

  return isNegative ? -cents : cents;
}

/**
 * Formats an ISO calendar date ("YYYY-MM-DD") to pt-BR ("DD/MM/YYYY").
 */
export function formatIsoDateBr(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Splits a total integer amount in cents across N installments deterministically,
 * allocating any remainder cents to the first installment so the sum equals totalAmountCents exactly.
 */
export function splitInstallmentCents(
  totalAmountCents: number,
  totalInstallments: number,
): number[] {
  if (!Number.isSafeInteger(totalAmountCents) || totalAmountCents <= 0) {
    throw new RangeError('Total amount must be a positive safe integer in cents.');
  }
  if (
    !Number.isInteger(totalInstallments) ||
    totalInstallments < MIN_INSTALLMENTS ||
    totalInstallments > MAX_INSTALLMENTS
  ) {
    throw new RangeError(
      `Total installments must be an integer between ${MIN_INSTALLMENTS} and ${MAX_INSTALLMENTS}.`,
    );
  }
  if (totalAmountCents < totalInstallments) {
    throw new RangeError('Total amount in cents must be at least 1 cent per installment.');
  }

  const baseCents = Math.floor(totalAmountCents / totalInstallments);
  const remainderCents = totalAmountCents % totalInstallments;

  return Array.from({ length: totalInstallments }, (_, index) =>
    index === 0 ? baseCents + remainderCents : baseCents,
  );
}
