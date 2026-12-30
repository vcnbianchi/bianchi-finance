import type { CreateAccountBodyInput, UpdateAccountBodyInput } from '@bianchi-finance/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateAfterAccountMutation, queryKeys } from '../../../shared/api/index.js';
import {
  archiveFinancialAccount,
  createFinancialAccount,
  listFinancialAccounts,
  unarchiveFinancialAccount,
  updateFinancialAccount,
} from '../api/accountsApi.js';

export function useFinancialAccountsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.accounts.all,
    queryFn: ({ signal }) => listFinancialAccounts(signal),
    enabled,
  });
}

export function useCreateFinancialAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateAccountBodyInput) => createFinancialAccount(payload),
    onSuccess: async () => {
      await invalidateAfterAccountMutation(queryClient);
    },
  });
}

export function useUpdateFinancialAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateAccountBodyInput }) =>
      updateFinancialAccount(id, payload),
    onSuccess: async () => {
      await invalidateAfterAccountMutation(queryClient);
    },
  });
}

export function useArchiveFinancialAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => archiveFinancialAccount(id),
    onSuccess: async () => {
      await invalidateAfterAccountMutation(queryClient);
    },
  });
}

export function useUnarchiveFinancialAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => unarchiveFinancialAccount(id),
    onSuccess: async () => {
      await invalidateAfterAccountMutation(queryClient);
    },
  });
}
