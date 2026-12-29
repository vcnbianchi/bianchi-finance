import {
  acceptShareInvitationResponseSchema,
  createSettlementResponseSchema,
  declineShareInvitationResponseSchema,
  settlementResponseSchema,
  shareInvitationListResponseSchema,
  sharedAuditEntryListResponseSchema,
  sharedBalancesResponseSchema,
  sharedTransactionListResponseSchema,
  sharedTransactionResponseSchema,
  type CancelSharedBodyInput,
  type CreateSettlementBodyInput,
  type CreateSettlementResponse,
  type SettlementDto,
  type ShareInvitationDto,
  type ShareTransactionBodyInput,
  type SharedAuditEntryDto,
  type SharedBalancesResponse,
  type SharedTransactionViewDto,
  type UpdateMyShareBodyInput,
  type UpdateSettlementAccountBodyInput,
  type UpdateSharedFieldsBodyInput,
} from '@bianchi-finance/shared';
import { requestJson } from './httpClient.js';

export type ShareTransactionPayload = ShareTransactionBodyInput;

export async function shareTransaction(
  transactionId: string,
  payload: ShareTransactionPayload,
  csrfTokenOverride?: string | null,
  idempotencyKey?: string | null,
): Promise<SharedTransactionViewDto> {
  const data = await requestJson(`/transactions/${transactionId}/share`, sharedTransactionResponseSchema, {
    method: 'POST',
    body: payload,
    csrfTokenOverride,
    idempotencyKey,
  });
  return data.transaction;
}

export async function listShareInvitations(signal?: AbortSignal): Promise<ShareInvitationDto[]> {
  const data = await requestJson('/share-invitations', shareInvitationListResponseSchema, {
    signal,
  });
  return data.invitations;
}

export async function acceptShareInvitation(
  shareId: string,
  csrfTokenOverride?: string | null,
): Promise<SharedTransactionViewDto> {
  const data = await requestJson(`/share-invitations/${shareId}/accept`, acceptShareInvitationResponseSchema, {
    method: 'POST',
    body: {},
    csrfTokenOverride,
  });
  return data.transaction;
}

export async function declineShareInvitation(shareId: string, csrfTokenOverride?: string | null): Promise<void> {
  await requestJson(`/share-invitations/${shareId}/decline`, declineShareInvitationResponseSchema, {
    method: 'POST',
    body: {},
    csrfTokenOverride,
  });
}

export async function listSharedTransactions(signal?: AbortSignal): Promise<SharedTransactionViewDto[]> {
  const data = await requestJson('/shared-transactions', sharedTransactionListResponseSchema, { signal });
  return data.transactions;
}

export async function updateSharedTransactionFields(
  transactionId: string,
  payload: UpdateSharedFieldsBodyInput,
  csrfTokenOverride?: string | null,
): Promise<SharedTransactionViewDto> {
  const data = await requestJson(`/shared-transactions/${transactionId}`, sharedTransactionResponseSchema, {
    method: 'PATCH',
    body: payload,
    csrfTokenOverride,
  });
  return data.transaction;
}

export async function listSharedTransactionAuditEntries(
  transactionId: string,
  signal?: AbortSignal,
): Promise<SharedAuditEntryDto[]> {
  const data = await requestJson(`/shared-transactions/${transactionId}/audit`, sharedAuditEntryListResponseSchema, {
    signal,
  });
  return data.entries;
}

export async function reconfirmSharedTransaction(
  transactionId: string,
  csrfTokenOverride?: string | null,
  expectedVersion?: number,
): Promise<SharedTransactionViewDto> {
  const data = await requestJson(`/shared-transactions/${transactionId}/reconfirm`, sharedTransactionResponseSchema, {
    method: 'POST',
    body: expectedVersion !== undefined ? { expectedVersion } : {},
    csrfTokenOverride,
  });
  return data.transaction;
}

export async function removeSharedParticipant(
  transactionId: string,
  shareId: string,
  csrfTokenOverride?: string | null,
  expectedVersion?: number,
): Promise<SharedTransactionViewDto> {
  const data = await requestJson(
    `/shared-transactions/${transactionId}/participants/${shareId}`,
    sharedTransactionResponseSchema,
    {
      method: 'DELETE',
      ...(expectedVersion !== undefined ? { body: { expectedVersion } } : {}),
      csrfTokenOverride,
    },
  );
  return data.transaction;
}

export async function cancelSharedTransaction(
  transactionId: string,
  reason: string | null,
  csrfTokenOverride?: string | null,
  expectedVersion?: number,
): Promise<SharedTransactionViewDto> {
  const body: CancelSharedBodyInput = {
    ...(reason ? { reason } : {}),
    ...(expectedVersion !== undefined ? { expectedVersion } : {}),
  };
  const data = await requestJson(`/shared-transactions/${transactionId}/cancel`, sharedTransactionResponseSchema, {
    method: 'POST',
    body,
    csrfTokenOverride,
  });
  return data.transaction;
}

export async function updateMyShareMetadata(
  transactionId: string,
  payload: UpdateMyShareBodyInput,
  csrfTokenOverride?: string | null,
): Promise<SharedTransactionViewDto> {
  const data = await requestJson(`/shared-transactions/${transactionId}/my-share`, sharedTransactionResponseSchema, {
    method: 'PATCH',
    body: payload,
    csrfTokenOverride,
  });
  return data.transaction;
}

export async function fetchSharedBalances(signal?: AbortSignal): Promise<SharedBalancesResponse> {
  return requestJson('/shared-balances', sharedBalancesResponseSchema, { signal });
}

export async function createSettlement(
  payload: CreateSettlementBodyInput,
  csrfTokenOverride?: string | null,
  idempotencyKey?: string | null,
): Promise<CreateSettlementResponse> {
  return requestJson('/settlements', createSettlementResponseSchema, {
    method: 'POST',
    body: payload,
    csrfTokenOverride,
    idempotencyKey,
  });
}

export async function updateMySettlementAccount(
  settlementId: string,
  financialAccountId: string | null,
  csrfTokenOverride?: string | null,
): Promise<SettlementDto> {
  const body: UpdateSettlementAccountBodyInput = { financialAccountId };
  const data = await requestJson(`/settlements/${settlementId}/my-account`, settlementResponseSchema, {
    method: 'PATCH',
    body,
    csrfTokenOverride,
  });
  return data.settlement;
}
