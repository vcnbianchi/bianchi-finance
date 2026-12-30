import {
  API_ERROR_CODES,
  type CreateSettlementBodyInput,
  type ShareTransactionBodyInput,
  type UpdateMyShareBodyInput,
  type UpdateSharedFieldsBodyInput,
} from '@bianchi-finance/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  invalidateAfterSettlementMutation,
  invalidateAfterSharingMutation,
  queryKeys,
} from '../../../shared/api/index.js';
import {
  acceptShareInvitation,
  cancelSharedTransaction,
  createSettlement,
  declineShareInvitation,
  fetchSharedBalances,
  listShareInvitations,
  listSharedTransactionAuditEntries,
  listSharedTransactions,
  reconfirmSharedTransaction,
  removeSharedParticipant,
  shareTransaction,
  updateMySettlementAccount,
  updateMyShareMetadata,
  updateSharedTransactionFields,
} from '../api/sharingApi.js';

// Collaborative queries use staleTime: 0 so navigating to /shared always fetches
// invitations or edits made by other participants while rendering cached data instantly.
export function useShareInvitationsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.sharing.invitations(),
    queryFn: ({ signal }) => listShareInvitations(signal),
    enabled,
    staleTime: 0,
  });
}

export function useSharedTransactionsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.sharing.transactions(),
    queryFn: ({ signal }) => listSharedTransactions(signal),
    enabled,
    staleTime: 0,
  });
}

export function useSharedBalancesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.sharing.balances(),
    queryFn: ({ signal }) => fetchSharedBalances(signal),
    enabled,
    staleTime: 0,
  });
}

export function useSharedAuditEntriesQuery(transactionId: string | null) {
  return useQuery({
    queryKey: queryKeys.sharing.audit(transactionId ?? ''),
    queryFn: ({ signal }) => listSharedTransactionAuditEntries(transactionId!, signal),
    enabled: Boolean(transactionId),
    staleTime: 0,
  });
}

export function useSharedNotificationCount(enabled = true): number {
  const invitationsQuery = useShareInvitationsQuery(enabled);
  const sharedTxsQuery = useSharedTransactionsQuery(enabled);

  const reconfirmCount = (sharedTxsQuery.data ?? []).filter(
    (tx) => !tx.cancelledAt && tx.myShare.invitationStatus === 'pending_reconfirmation',
  ).length;

  return (invitationsQuery.data?.length ?? 0) + reconfirmCount;
}

export function useShareTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      transactionId,
      payload,
      idempotencyKey,
    }: {
      transactionId: string;
      payload: ShareTransactionBodyInput;
      idempotencyKey?: string | null;
    }) => shareTransaction(transactionId, payload, idempotencyKey),
    onSuccess: async () => {
      await invalidateAfterSharingMutation(queryClient);
    },
  });
}

export function useRespondInvitationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ shareId, decision }: { shareId: string; decision: 'accept' | 'decline' }) => {
      if (decision === 'accept') {
        await acceptShareInvitation(shareId);
      } else {
        await declineShareInvitation(shareId);
      }
    },
    onSuccess: async () => {
      await invalidateAfterSharingMutation(queryClient);
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.isCode(API_ERROR_CODES.SHARE_INVITATION_ALREADY_RESPONDED)) {
        await invalidateAfterSharingMutation(queryClient);
      }
    },
  });
}

export function useReconfirmSharedMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ transactionId, expectedVersion }: { transactionId: string; expectedVersion?: number }) =>
      reconfirmSharedTransaction(transactionId, expectedVersion),
    onSuccess: async () => {
      await invalidateAfterSharingMutation(queryClient);
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.isCode(API_ERROR_CODES.VERSION_CONFLICT)) {
        await invalidateAfterSharingMutation(queryClient);
      }
    },
  });
}

export function useUpdateSharedFieldsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ transactionId, payload }: { transactionId: string; payload: UpdateSharedFieldsBodyInput }) =>
      updateSharedTransactionFields(transactionId, payload),
    onSuccess: async () => {
      await invalidateAfterSharingMutation(queryClient);
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.isCode(API_ERROR_CODES.VERSION_CONFLICT)) {
        await invalidateAfterSharingMutation(queryClient);
      }
    },
  });
}

export function useRemoveSharedParticipantMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      transactionId,
      shareId,
      expectedVersion,
    }: {
      transactionId: string;
      shareId: string;
      expectedVersion?: number;
    }) => removeSharedParticipant(transactionId, shareId, expectedVersion),
    onSuccess: async () => {
      await invalidateAfterSharingMutation(queryClient);
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.isCode(API_ERROR_CODES.VERSION_CONFLICT)) {
        await invalidateAfterSharingMutation(queryClient);
      }
    },
  });
}

export function useCancelSharedTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      transactionId,
      reason,
      expectedVersion,
    }: {
      transactionId: string;
      reason: string | null;
      expectedVersion?: number;
    }) => cancelSharedTransaction(transactionId, reason, expectedVersion),
    onSuccess: async () => {
      await invalidateAfterSharingMutation(queryClient);
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.isCode(API_ERROR_CODES.VERSION_CONFLICT)) {
        await invalidateAfterSharingMutation(queryClient);
      }
    },
  });
}

export function useUpdateMyShareMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ transactionId, payload }: { transactionId: string; payload: UpdateMyShareBodyInput }) =>
      updateMyShareMetadata(transactionId, payload),
    onSuccess: async () => {
      await invalidateAfterSharingMutation(queryClient);
    },
  });
}

export function useCreateSettlementMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ payload, idempotencyKey }: { payload: CreateSettlementBodyInput; idempotencyKey?: string | null }) =>
      createSettlement(payload, idempotencyKey),
    onSuccess: async () => {
      await invalidateAfterSettlementMutation(queryClient);
    },
  });
}

export function useUpdateSettlementAccountMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ settlementId, financialAccountId }: { settlementId: string; financialAccountId: string | null }) =>
      updateMySettlementAccount(settlementId, financialAccountId),
    onSuccess: async () => {
      await invalidateAfterSettlementMutation(queryClient);
    },
  });
}
