import {
  accountListResponseSchema,
  accountResponseSchema,
  cardListResponseSchema,
  cardResponseSchema,
  categoryListResponseSchema,
  categoryResponseSchema,
  expenseAdjustmentListResponseSchema,
  expenseAdjustmentResponseSchema,
  installmentPurchaseDetailResponseSchema,
  statementListResponseSchema,
  transactionListResponseSchema,
  transactionResponseSchema,
  type CategoryDto,
  type CategoryFilter,
  type CreateAccountBodyInput,
  type CreateCardBodyInput,
  type CreateCategoryBodyInput,
  type CreateExpenseAdjustmentBodyInput,
  type CreateInstallmentPurchaseBodyInput,
  type CreateTransactionBodyInput,
  type CreditCardDto,
  type ExpenseAdjustmentDto,
  type FinancialAccountDto,
  type InstallmentPurchaseDetailResponse,
  type StatementDto,
  type TransactionDto,
  type TransactionListResponse,
  type TransactionType,
  type UpdateAccountBodyInput,
  type UpdateCardBodyInput,
  type UpdateCategoryBodyInput,
  type UpdateTransactionBodyInput,
} from '@bianchi-finance/shared';
import { requestJson, requestVoid } from './httpClient.js';

export async function listFinancialAccounts(signal?: AbortSignal): Promise<FinancialAccountDto[]> {
  const data = await requestJson('/accounts', accountListResponseSchema, {
    signal,
  });
  return data.accounts;
}

export async function createFinancialAccount(
  payload: CreateAccountBodyInput,
  csrfTokenOverride?: string | null,
): Promise<FinancialAccountDto> {
  const data = await requestJson('/accounts', accountResponseSchema, {
    method: 'POST',
    body: payload,
    csrfTokenOverride,
  });
  return data.account;
}

export async function updateFinancialAccount(
  id: string,
  payload: UpdateAccountBodyInput,
  csrfTokenOverride?: string | null,
): Promise<FinancialAccountDto> {
  const data = await requestJson(`/accounts/${id}`, accountResponseSchema, {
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
  const data = await requestJson(`/accounts/${id}/archive`, accountResponseSchema, {
    method: 'POST',
    csrfTokenOverride,
  });
  return data.account;
}

export async function unarchiveFinancialAccount(
  id: string,
  csrfTokenOverride?: string | null,
): Promise<FinancialAccountDto> {
  const data = await requestJson(`/accounts/${id}/unarchive`, accountResponseSchema, {
    method: 'POST',
    csrfTokenOverride,
  });
  return data.account;
}

export async function listCreditCards(signal?: AbortSignal): Promise<CreditCardDto[]> {
  const data = await requestJson('/cards', cardListResponseSchema, { signal });
  return data.creditCards;
}

export async function createCreditCard(
  payload: CreateCardBodyInput,
  csrfTokenOverride?: string | null,
): Promise<CreditCardDto> {
  const data = await requestJson('/cards', cardResponseSchema, {
    method: 'POST',
    body: payload,
    csrfTokenOverride,
  });
  return data.creditCard;
}

export async function updateCreditCard(
  id: string,
  payload: UpdateCardBodyInput,
  csrfTokenOverride?: string | null,
): Promise<CreditCardDto> {
  const data = await requestJson(`/cards/${id}`, cardResponseSchema, {
    method: 'PATCH',
    body: payload,
    csrfTokenOverride,
  });
  return data.creditCard;
}

export async function archiveCreditCard(id: string, csrfTokenOverride?: string | null): Promise<CreditCardDto> {
  const data = await requestJson(`/cards/${id}/archive`, cardResponseSchema, {
    method: 'POST',
    csrfTokenOverride,
  });
  return data.creditCard;
}

export async function unarchiveCreditCard(id: string, csrfTokenOverride?: string | null): Promise<CreditCardDto> {
  const data = await requestJson(`/cards/${id}/unarchive`, cardResponseSchema, {
    method: 'POST',
    csrfTokenOverride,
  });
  return data.creditCard;
}

export async function listCardStatements(creditCardId: string): Promise<StatementDto[]> {
  const data = await requestJson(`/cards/${creditCardId}/statements`, statementListResponseSchema);
  return data.statements;
}

export async function listCategories(signal?: AbortSignal): Promise<CategoryDto[]> {
  const data = await requestJson('/categories', categoryListResponseSchema, { signal });
  return data.categories;
}

export async function createCategory(
  payload: CreateCategoryBodyInput,
  csrfTokenOverride?: string | null,
): Promise<CategoryDto> {
  const data = await requestJson('/categories', categoryResponseSchema, {
    method: 'POST',
    body: payload,
    csrfTokenOverride,
  });
  return data.category;
}

export async function renameCategory(
  id: string,
  payload: UpdateCategoryBodyInput,
  csrfTokenOverride?: string | null,
): Promise<CategoryDto> {
  const data = await requestJson(`/categories/${id}`, categoryResponseSchema, {
    method: 'PATCH',
    body: payload,
    csrfTokenOverride,
  });
  return data.category;
}

export async function archiveCategory(id: string, csrfTokenOverride?: string | null): Promise<CategoryDto> {
  const data = await requestJson(`/categories/${id}/archive`, categoryResponseSchema, {
    method: 'POST',
    csrfTokenOverride,
  });
  return data.category;
}

export async function unarchiveCategory(id: string, csrfTokenOverride?: string | null): Promise<CategoryDto> {
  const data = await requestJson(`/categories/${id}/unarchive`, categoryResponseSchema, {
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
  await requestVoid(`/categories/${id}${query}`, {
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

export type TransactionWritePayload = CreateTransactionBodyInput;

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
  return requestJson(`/transactions${query}`, transactionListResponseSchema, { signal });
}

export async function createTransaction(
  payload: TransactionWritePayload,
  csrfTokenOverride?: string | null,
): Promise<TransactionDto> {
  const data = await requestJson('/transactions', transactionResponseSchema, {
    method: 'POST',
    body: payload,
    csrfTokenOverride,
  });
  return data.transaction;
}

export async function updateTransaction(
  id: string,
  payload: UpdateTransactionBodyInput,
  csrfTokenOverride?: string | null,
): Promise<TransactionDto> {
  const data = await requestJson(`/transactions/${id}`, transactionResponseSchema, {
    method: 'PATCH',
    body: payload,
    csrfTokenOverride,
  });
  return data.transaction;
}

export async function deleteTransaction(id: string, csrfTokenOverride?: string | null): Promise<void> {
  await requestVoid(`/transactions/${id}`, {
    method: 'DELETE',
    csrfTokenOverride,
  });
}

export type CreateInstallmentPurchasePayload = CreateInstallmentPurchaseBodyInput;

export async function createInstallmentPurchase(
  payload: CreateInstallmentPurchasePayload,
  csrfTokenOverride?: string | null,
): Promise<InstallmentPurchaseDetailResponse> {
  return requestJson('/installment-purchases', installmentPurchaseDetailResponseSchema, {
    method: 'POST',
    body: payload,
    csrfTokenOverride,
  });
}

export async function getInstallmentPurchase(
  id: string,
  signal?: AbortSignal,
): Promise<InstallmentPurchaseDetailResponse> {
  return requestJson(`/installment-purchases/${id}`, installmentPurchaseDetailResponseSchema, { signal });
}

export async function deleteInstallmentPurchase(id: string, csrfTokenOverride?: string | null): Promise<void> {
  await requestVoid(`/installment-purchases/${id}`, {
    method: 'DELETE',
    csrfTokenOverride,
  });
}

export async function listExpenseAdjustments(
  transactionId: string,
  signal?: AbortSignal,
): Promise<ExpenseAdjustmentDto[]> {
  const data = await requestJson(`/transactions/${transactionId}/adjustments`, expenseAdjustmentListResponseSchema, {
    signal,
  });
  return data.adjustments;
}

export type CreateExpenseAdjustmentPayload = CreateExpenseAdjustmentBodyInput;

export async function createExpenseAdjustment(
  transactionId: string,
  payload: CreateExpenseAdjustmentPayload,
  csrfTokenOverride?: string | null,
): Promise<ExpenseAdjustmentDto> {
  const data = await requestJson(`/transactions/${transactionId}/adjustments`, expenseAdjustmentResponseSchema, {
    method: 'POST',
    body: payload,
    csrfTokenOverride,
  });
  return data.adjustment;
}
