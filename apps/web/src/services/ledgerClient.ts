import type {
  BankCode,
  CardBrand,
  CategoryDto,
  CategoryFilter,
  CreditCardDto,
  FinancialAccountDto,
  FinancialAccountType,
  InstallmentPurchaseDetailResponse,
  StatementDto,
  TransactionDto,
  TransactionListResponse,
  TransactionType,
} from '@bianchi-finance/shared';
import { AuthApiError, getCsrfTokenFromDocument } from './authClient.js';

async function requestJson<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    csrfTokenOverride?: string | null;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  const method = options.method ?? 'GET';

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (method !== 'GET' && method !== 'HEAD') {
    const token = options.csrfTokenOverride ?? getCsrfTokenFromDocument();
    if (token) {
      headers['x-csrf-token'] = token;
    }
  }

  const response = await fetch(url, {
    method,
    credentials: 'include',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const message =
      typeof data.error === 'string'
        ? data.error
        : typeof data.message === 'string'
          ? data.message
          : `Erro na requisição (${response.status}).`;
    throw new AuthApiError(message, response.status, data);
  }

  return data as T;
}

export async function listFinancialAccounts(): Promise<FinancialAccountDto[]> {
  const data = await requestJson<{ accounts: FinancialAccountDto[] }>('/financial-accounts');
  return data.accounts;
}

export async function createFinancialAccount(
  payload: {
    name: string;
    type: FinancialAccountType;
    bankCode: BankCode;
    branchNumber?: string | null;
    accountNumber?: string | null;
    accountDigit?: string | null;
    initialBalanceCents: number;
  },
  csrfTokenOverride?: string | null,
): Promise<FinancialAccountDto> {
  const data = await requestJson<{ account: FinancialAccountDto }>('/financial-accounts', {
    method: 'POST',
    body: payload,
    csrfTokenOverride,
  });
  return data.account;
}

export async function updateFinancialAccount(
  id: string,
  payload: Partial<{
    name: string;
    type: FinancialAccountType;
    bankCode: BankCode;
    branchNumber: string | null;
    accountNumber: string | null;
    accountDigit: string | null;
    initialBalanceCents: number;
  }>,
  csrfTokenOverride?: string | null,
): Promise<FinancialAccountDto> {
  const data = await requestJson<{ account: FinancialAccountDto }>(`/financial-accounts/${id}`, {
    method: 'PATCH',
    body: payload,
    csrfTokenOverride,
  });
  return data.account;
}

export async function archiveFinancialAccount(
  id: string,
  csrfTokenOverride?: string | null,
): Promise<FinancialAccountDto> {
  const data = await requestJson<{ account: FinancialAccountDto }>(
    `/financial-accounts/${id}/archive`,
    { method: 'POST', csrfTokenOverride },
  );
  return data.account;
}

export async function unarchiveFinancialAccount(
  id: string,
  csrfTokenOverride?: string | null,
): Promise<FinancialAccountDto> {
  const data = await requestJson<{ account: FinancialAccountDto }>(
    `/financial-accounts/${id}/unarchive`,
    { method: 'POST', csrfTokenOverride },
  );
  return data.account;
}

export async function listCreditCards(): Promise<CreditCardDto[]> {
  const data = await requestJson<{ creditCards: CreditCardDto[] }>('/credit-cards');
  return data.creditCards;
}

export async function createCreditCard(
  payload: {
    name: string;
    brand: CardBrand;
    closingDay: number;
    dueDay: number;
  },
  csrfTokenOverride?: string | null,
): Promise<CreditCardDto> {
  const data = await requestJson<{ creditCard: CreditCardDto }>('/credit-cards', {
    method: 'POST',
    body: payload,
    csrfTokenOverride,
  });
  return data.creditCard;
}

export async function updateCreditCard(
  id: string,
  payload: Partial<{
    name: string;
    brand: CardBrand;
    closingDay: number;
    dueDay: number;
  }>,
  csrfTokenOverride?: string | null,
): Promise<CreditCardDto> {
  const data = await requestJson<{ creditCard: CreditCardDto }>(`/credit-cards/${id}`, {
    method: 'PATCH',
    body: payload,
    csrfTokenOverride,
  });
  return data.creditCard;
}

export async function archiveCreditCard(
  id: string,
  csrfTokenOverride?: string | null,
): Promise<CreditCardDto> {
  const data = await requestJson<{ creditCard: CreditCardDto }>(`/credit-cards/${id}/archive`, {
    method: 'POST',
    csrfTokenOverride,
  });
  return data.creditCard;
}

export async function unarchiveCreditCard(
  id: string,
  csrfTokenOverride?: string | null,
): Promise<CreditCardDto> {
  const data = await requestJson<{ creditCard: CreditCardDto }>(`/credit-cards/${id}/unarchive`, {
    method: 'POST',
    csrfTokenOverride,
  });
  return data.creditCard;
}

export async function listCardStatements(creditCardId: string): Promise<StatementDto[]> {
  const data = await requestJson<{ statements: StatementDto[] }>(
    `/credit-cards/${creditCardId}/statements`,
  );
  return data.statements;
}

export async function listCategories(): Promise<CategoryDto[]> {
  const data = await requestJson<{ categories: CategoryDto[] }>('/categories');
  return data.categories;
}

export async function createCategory(
  payload: { name: string },
  csrfTokenOverride?: string | null,
): Promise<CategoryDto> {
  const data = await requestJson<{ category: CategoryDto }>('/categories', {
    method: 'POST',
    body: payload,
    csrfTokenOverride,
  });
  return data.category;
}

export async function renameCategory(
  id: string,
  payload: { name: string },
  csrfTokenOverride?: string | null,
): Promise<CategoryDto> {
  const data = await requestJson<{ category: CategoryDto }>(`/categories/${id}`, {
    method: 'PATCH',
    body: payload,
    csrfTokenOverride,
  });
  return data.category;
}

export async function archiveCategory(
  id: string,
  csrfTokenOverride?: string | null,
): Promise<CategoryDto> {
  const data = await requestJson<{ category: CategoryDto }>(`/categories/${id}/archive`, {
    method: 'POST',
    csrfTokenOverride,
  });
  return data.category;
}

export async function unarchiveCategory(
  id: string,
  csrfTokenOverride?: string | null,
): Promise<CategoryDto> {
  const data = await requestJson<{ category: CategoryDto }>(`/categories/${id}/unarchive`, {
    method: 'POST',
    csrfTokenOverride,
  });
  return data.category;
}

export async function deleteCategory(
  id: string,
  options?: { replacementCategoryId?: string; uncategorize?: boolean },
  csrfTokenOverride?: string | null,
): Promise<void> {
  const params = new URLSearchParams();
  if (options?.replacementCategoryId) {
    params.set('replacementCategoryId', options.replacementCategoryId);
  } else if (options?.uncategorize) {
    params.set('uncategorize', 'true');
  }
  const query = params.toString() ? `?${params.toString()}` : '';
  await requestJson<void>(`/categories/${id}${query}`, {
    method: 'DELETE',
    csrfTokenOverride,
  });
}

export interface ListTransactionsFilters {
  startDate?: string;
  endDate?: string;
  type?: TransactionType;
  financialAccountId?: string;
  creditCardId?: string;
  statementId?: string;
  categoryId?: CategoryFilter;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface TransactionWritePayload {
  type: TransactionType;
  description: string;
  amountCents: number;
  occurredOn: string;
  financialAccountId?: string | null;
  destinationFinancialAccountId?: string | null;
  creditCardId?: string | null;
  statementId?: string | null;
  categoryId?: string | null;
}

export async function listTransactions(
  filters: ListTransactionsFilters = {},
  signal?: AbortSignal,
): Promise<TransactionListResponse> {
  const params = new URLSearchParams();
  if (filters.startDate) params.set('startDate', filters.startDate);
  if (filters.endDate) params.set('endDate', filters.endDate);
  if (filters.type) params.set('type', filters.type);
  if (filters.financialAccountId) params.set('financialAccountId', filters.financialAccountId);
  if (filters.creditCardId) params.set('creditCardId', filters.creditCardId);
  if (filters.statementId) params.set('statementId', filters.statementId);
  if (filters.categoryId) params.set('categoryId', filters.categoryId);
  if (filters.search?.trim()) params.set('search', filters.search.trim());
  if (filters.page) params.set('page', String(filters.page));
  if (filters.pageSize) params.set('pageSize', String(filters.pageSize));

  const query = params.toString() ? `?${params.toString()}` : '';
  return requestJson<TransactionListResponse>(`/transactions${query}`, { signal });
}

export async function createTransaction(
  payload: TransactionWritePayload,
  csrfTokenOverride?: string | null,
): Promise<TransactionDto> {
  const data = await requestJson<{ transaction: TransactionDto }>('/transactions', {
    method: 'POST',
    body: payload,
    csrfTokenOverride,
  });
  return data.transaction;
}

export async function updateTransaction(
  id: string,
  payload: Partial<TransactionWritePayload>,
  csrfTokenOverride?: string | null,
): Promise<TransactionDto> {
  const data = await requestJson<{ transaction: TransactionDto }>(`/transactions/${id}`, {
    method: 'PATCH',
    body: payload,
    csrfTokenOverride,
  });
  return data.transaction;
}

export async function deleteTransaction(
  id: string,
  csrfTokenOverride?: string | null,
): Promise<void> {
  await requestJson<void>(`/transactions/${id}`, {
    method: 'DELETE',
    csrfTokenOverride,
  });
}

export interface CreateInstallmentPurchasePayload {
  description: string;
  totalAmountCents: number;
  totalInstallments: number;
  purchaseDate: string;
  creditCardId: string;
  categoryId?: string | null;
}

export async function createInstallmentPurchase(
  payload: CreateInstallmentPurchasePayload,
  csrfTokenOverride?: string | null,
): Promise<InstallmentPurchaseDetailResponse> {
  return requestJson<InstallmentPurchaseDetailResponse>('/installment-purchases', {
    method: 'POST',
    body: payload,
    csrfTokenOverride,
  });
}

export async function getInstallmentPurchase(
  id: string,
  signal?: AbortSignal,
): Promise<InstallmentPurchaseDetailResponse> {
  return requestJson<InstallmentPurchaseDetailResponse>(`/installment-purchases/${id}`, { signal });
}

export async function deleteInstallmentPurchase(
  id: string,
  csrfTokenOverride?: string | null,
): Promise<void> {
  await requestJson<void>(`/installment-purchases/${id}`, {
    method: 'DELETE',
    csrfTokenOverride,
  });
}
