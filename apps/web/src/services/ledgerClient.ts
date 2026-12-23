import type {
  BankCode,
  CardBrand,
  CategoryDto,
  CreditCardDto,
  FinancialAccountDto,
  FinancialAccountType,
  StatementDto,
} from '@bianchi-finance/shared';
import { AuthApiError, getCsrfTokenFromDocument } from './authClient.js';

async function requestJson<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    csrfTokenOverride?: string | null;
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
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const message =
      typeof data.message === 'string'
        ? data.message
        : `Erro na requisição (${response.status}).`;
    throw new AuthApiError(message, response.status);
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
  replacementCategoryId?: string,
  csrfTokenOverride?: string | null,
): Promise<void> {
  const query = replacementCategoryId
    ? `?replacementCategoryId=${encodeURIComponent(replacementCategoryId)}`
    : '';
  await requestJson<void>(`/categories/${id}${query}`, {
    method: 'DELETE',
    csrfTokenOverride,
  });
}
