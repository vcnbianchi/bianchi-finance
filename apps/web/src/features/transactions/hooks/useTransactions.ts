import {
  API_ERROR_CODES,
  type CreateExpenseAdjustmentBodyInput,
  type CreateInstallmentPurchaseBodyInput,
  type CreateTransactionBodyInput,
  type UpdateTransactionBodyInput,
} from '@bianchi-finance/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  invalidateAfterAdjustmentMutation,
  invalidateAfterTransactionMutation,
  queryKeys,
} from '../../../shared/api/index.js';
import {
  createExpenseAdjustment,
  createInstallmentPurchase,
  createTransaction,
  deleteInstallmentPurchase,
  deleteTransaction,
  getInstallmentPurchase,
  listExpenseAdjustments,
  listTransactions,
  updateTransaction,
  type ListTransactionsFilters,
} from '../api/transactionsApi.js';

export function useTransactionsListQuery(filters: ListTransactionsFilters, enabled = true) {
  return useQuery({
    queryKey: queryKeys.transactions.list(filters as Record<string, unknown>),
    queryFn: ({ signal }) => listTransactions(filters, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useCreateTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      payload,
      idempotencyKey,
    }: {
      payload: CreateTransactionBodyInput;
      idempotencyKey?: string | null;
    }) => createTransaction(payload, idempotencyKey),
    onSuccess: async (saved) => {
      await invalidateAfterTransactionMutation(queryClient, saved.creditCardId ? [saved.creditCardId] : undefined);
    },
  });
}

export function useUpdateTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: UpdateTransactionBodyInput;
      previousCardId?: string | null;
    }) => updateTransaction(id, payload),
    onSuccess: async (saved, variables) => {
      const cardIds = new Set<string>();
      if (variables.previousCardId) cardIds.add(variables.previousCardId);
      if (saved.creditCardId) cardIds.add(saved.creditCardId);
      await invalidateAfterTransactionMutation(queryClient, cardIds.size > 0 ? Array.from(cardIds) : undefined);
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.isCode(API_ERROR_CODES.VERSION_CONFLICT)) {
        await invalidateAfterTransactionMutation(queryClient);
      }
    },
  });
}

export function useDeleteTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string; creditCardId?: string | null }) => deleteTransaction(id),
    onSuccess: async (_data, variables) => {
      await invalidateAfterTransactionMutation(
        queryClient,
        variables.creditCardId ? [variables.creditCardId] : undefined,
      );
    },
  });
}

export function useInstallmentPurchaseDetailQuery(installmentPurchaseId: string | null) {
  return useQuery({
    queryKey: queryKeys.installmentPurchases.detail(installmentPurchaseId ?? ''),
    queryFn: ({ signal }) => getInstallmentPurchase(installmentPurchaseId!, signal),
    enabled: Boolean(installmentPurchaseId),
  });
}

export function useCreateInstallmentPurchaseMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      payload,
      idempotencyKey,
    }: {
      payload: CreateInstallmentPurchaseBodyInput;
      idempotencyKey?: string | null;
    }) => createInstallmentPurchase(payload, idempotencyKey),
    onSuccess: async (_data, variables) => {
      await invalidateAfterTransactionMutation(queryClient, [variables.payload.creditCardId]);
    },
  });
}

export function useDeleteInstallmentPurchaseMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: { id: string; creditCardId?: string | null }) => deleteInstallmentPurchase(id),
    onSuccess: async (_data, variables) => {
      await invalidateAfterTransactionMutation(
        queryClient,
        variables.creditCardId ? [variables.creditCardId] : undefined,
      );
    },
  });
}

export function useExpenseAdjustmentsQuery(transactionId: string | null) {
  return useQuery({
    queryKey: queryKeys.expenseAdjustments.byTransaction(transactionId ?? ''),
    queryFn: ({ signal }) => listExpenseAdjustments(transactionId!, signal),
    enabled: Boolean(transactionId),
  });
}

export function useCreateExpenseAdjustmentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      transactionId,
      payload,
      idempotencyKey,
    }: {
      transactionId: string;
      payload: CreateExpenseAdjustmentBodyInput;
      idempotencyKey?: string | null;
    }) => createExpenseAdjustment(transactionId, payload, idempotencyKey),
    onSuccess: async (_data, variables) => {
      await invalidateAfterAdjustmentMutation(queryClient, variables.transactionId);
    },
  });
}
