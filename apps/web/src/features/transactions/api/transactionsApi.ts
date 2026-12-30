import {
  expenseAdjustmentListResponseSchema,
  expenseAdjustmentResponseSchema,
  installmentPurchaseDetailResponseSchema,
  transactionListResponseSchema,
  transactionResponseSchema,
  type CategoryFilter,
  type CreateExpenseAdjustmentBodyInput,
  type CreateInstallmentPurchaseBodyInput,
  type CreateTransactionBodyInput,
  type ExpenseAdjustmentDto,
  type InstallmentPurchaseDetailResponse,
  type ListTransactionsQueryInput,
  type TransactionDto,
  type TransactionListResponse,
  type UpdateTransactionBodyInput,
} from '@bianchi-finance/shared';
import { requestJson, requestVoid } from '../../../shared/api/index.js';

export type ListTransactionsFilters = Omit<ListTransactionsQueryInput, 'categoryId' | 'page' | 'pageSize'> & {
  categoryId?: CategoryFilter;
  page?: number;
  pageSize?: number;
};

export type TransactionWritePayload = CreateTransactionBodyInput;
export type CreateInstallmentPurchasePayload = CreateInstallmentPurchaseBodyInput;
export type CreateExpenseAdjustmentPayload = CreateExpenseAdjustmentBodyInput;

export async function listTransactions(
  filters: ListTransactionsFilters = {},
  signal?: AbortSignal,
): Promise<TransactionListResponse> {
  const queryParams: ListTransactionsQueryInput = {
    ...(filters.startDate ? { startDate: filters.startDate } : {}),
    ...(filters.endDate ? { endDate: filters.endDate } : {}),
    ...(filters.type ? { type: filters.type } : {}),
    ...(filters.financialAccountId ? { financialAccountId: filters.financialAccountId } : {}),
    ...(filters.creditCardId ? { creditCardId: filters.creditCardId } : {}),
    ...(filters.statementId ? { statementId: filters.statementId } : {}),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(filters.search?.trim() ? { search: filters.search.trim() } : {}),
    ...(filters.page ? { page: filters.page } : {}),
    ...(filters.pageSize ? { pageSize: filters.pageSize } : {}),
  };

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(queryParams)) {
    if (value !== undefined) params.set(key, String(value));
  }

  const query = params.toString() ? `?${params.toString()}` : '';
  return requestJson(`/transactions${query}`, transactionListResponseSchema, { signal });
}

export async function createTransaction(
  payload: TransactionWritePayload,
  idempotencyKey?: string | null,
): Promise<TransactionDto> {
  const data = await requestJson('/transactions', transactionResponseSchema, {
    method: 'POST',
    body: payload,
    idempotencyKey,
  });
  return data.transaction;
}

export async function updateTransaction(id: string, payload: UpdateTransactionBodyInput): Promise<TransactionDto> {
  const data = await requestJson(`/transactions/${id}`, transactionResponseSchema, {
    method: 'PATCH',
    body: payload,
  });
  return data.transaction;
}

export async function deleteTransaction(id: string): Promise<void> {
  await requestVoid(`/transactions/${id}`, { method: 'DELETE' });
}

export async function createInstallmentPurchase(
  payload: CreateInstallmentPurchasePayload,
  idempotencyKey?: string | null,
): Promise<InstallmentPurchaseDetailResponse> {
  return requestJson('/installment-purchases', installmentPurchaseDetailResponseSchema, {
    method: 'POST',
    body: payload,
    idempotencyKey,
  });
}

export async function getInstallmentPurchase(
  id: string,
  signal?: AbortSignal,
): Promise<InstallmentPurchaseDetailResponse> {
  return requestJson(`/installment-purchases/${id}`, installmentPurchaseDetailResponseSchema, { signal });
}

export async function deleteInstallmentPurchase(id: string): Promise<void> {
  await requestVoid(`/installment-purchases/${id}`, { method: 'DELETE' });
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

export async function createExpenseAdjustment(
  transactionId: string,
  payload: CreateExpenseAdjustmentPayload,
  idempotencyKey?: string | null,
): Promise<ExpenseAdjustmentDto> {
  const data = await requestJson(`/transactions/${transactionId}/adjustments`, expenseAdjustmentResponseSchema, {
    method: 'POST',
    body: payload,
    idempotencyKey,
  });
  return data.adjustment;
}
