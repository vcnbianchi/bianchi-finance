import type {
  InvitableParticipantRole,
  ParticipantBalanceDto,
  SettlementDirection,
  SettlementDto,
  ShareInvitationDto,
  SharedAuditEntryDto,
  SharedBalancesResponse,
  SharedTransactionViewDto,
  SplitRule,
  VisibilityScope,
} from '@bianchi-finance/shared';
import { requestJson } from './httpClient.js';

export interface ShareTransactionPayload {
  splitRule: SplitRule;
  ownerShareAmountCents: number;
  ownerSharePercentageBps?: number | null;
  participants: Array<{
    email: string;
    role: InvitableParticipantRole;
    visibilityScope?: VisibilityScope;
    shareAmountCents: number;
    sharePercentageBps?: number | null;
  }>;
}

export async function shareTransaction(
  transactionId: string,
  payload: ShareTransactionPayload,
  csrfTokenOverride?: string | null,
  idempotencyKey?: string | null,
): Promise<SharedTransactionViewDto> {
  const data = await requestJson<{ transaction: SharedTransactionViewDto }>(`/transactions/${transactionId}/share`, {
    method: 'POST',
    body: payload,
    csrfTokenOverride,
    idempotencyKey,
  });
  return data.transaction;
}

export async function listShareInvitations(signal?: AbortSignal): Promise<ShareInvitationDto[]> {
  const data = await requestJson<{ invitations: ShareInvitationDto[] }>('/share-invitations', {
    signal,
  });
  return data.invitations;
}

export async function acceptShareInvitation(
  shareId: string,
  csrfTokenOverride?: string | null,
): Promise<SharedTransactionViewDto> {
  const data = await requestJson<{ status: 'accepted'; transaction: SharedTransactionViewDto }>(
    `/share-invitations/${shareId}/accept`,
    {
      method: 'POST',
      body: {},
      csrfTokenOverride,
    },
  );
  return data.transaction;
}

export async function declineShareInvitation(shareId: string, csrfTokenOverride?: string | null): Promise<void> {
  await requestJson<{ status: 'declined'; shareId: string }>(`/share-invitations/${shareId}/decline`, {
    method: 'POST',
    body: {},
    csrfTokenOverride,
  });
}

export async function listSharedTransactions(signal?: AbortSignal): Promise<SharedTransactionViewDto[]> {
  const data = await requestJson<{ transactions: SharedTransactionViewDto[] }>('/shared-transactions', { signal });
  return data.transactions;
}

export async function updateSharedTransactionFields(
  transactionId: string,
  payload: {
    description?: string;
    totalAmountCents?: number;
    splitRule?: SplitRule;
    shares?: Array<{
      shareId: string;
      shareAmountCents: number;
      sharePercentageBps?: number | null;
    }>;
    expectedVersion?: number;
  },
  csrfTokenOverride?: string | null,
): Promise<SharedTransactionViewDto> {
  const data = await requestJson<{ transaction: SharedTransactionViewDto }>(`/shared-transactions/${transactionId}`, {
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
  const data = await requestJson<{ entries: SharedAuditEntryDto[] }>(`/shared-transactions/${transactionId}/audit`, {
    signal,
  });
  return data.entries;
}

export async function reconfirmSharedTransaction(
  transactionId: string,
  csrfTokenOverride?: string | null,
  expectedVersion?: number,
): Promise<SharedTransactionViewDto> {
  const data = await requestJson<{ transaction: SharedTransactionViewDto }>(
    `/shared-transactions/${transactionId}/reconfirm`,
    {
      method: 'POST',
      body: expectedVersion !== undefined ? { expectedVersion } : {},
      csrfTokenOverride,
    },
  );
  return data.transaction;
}

export async function removeSharedParticipant(
  transactionId: string,
  shareId: string,
  csrfTokenOverride?: string | null,
  expectedVersion?: number,
): Promise<SharedTransactionViewDto> {
  const data = await requestJson<{ transaction: SharedTransactionViewDto }>(
    `/shared-transactions/${transactionId}/participants/${shareId}`,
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
  const body: { reason?: string; expectedVersion?: number } = {};
  if (reason) body.reason = reason;
  if (expectedVersion !== undefined) body.expectedVersion = expectedVersion;

  const data = await requestJson<{ transaction: SharedTransactionViewDto }>(
    `/shared-transactions/${transactionId}/cancel`,
    {
      method: 'POST',
      body,
      csrfTokenOverride,
    },
  );
  return data.transaction;
}

export async function updateMyShareMetadata(
  transactionId: string,
  payload: {
    categoryId?: string | null;
    privateNotes?: string | null;
  },
  csrfTokenOverride?: string | null,
): Promise<SharedTransactionViewDto> {
  const data = await requestJson<{ transaction: SharedTransactionViewDto }>(
    `/shared-transactions/${transactionId}/my-share`,
    {
      method: 'PATCH',
      body: payload,
      csrfTokenOverride,
    },
  );
  return data.transaction;
}

export async function fetchSharedBalances(signal?: AbortSignal): Promise<SharedBalancesResponse> {
  return requestJson<SharedBalancesResponse>('/shared-balances', { signal });
}

export async function createSettlement(
  payload: {
    direction: SettlementDirection;
    counterpartyUserId: string;
    amountCents: number;
    settledOn: string;
    financialAccountId?: string | null;
    transactionId?: string | null;
    notes?: string | null;
  },
  csrfTokenOverride?: string | null,
  idempotencyKey?: string | null,
): Promise<{ settlement: SettlementDto; balances: ParticipantBalanceDto[] }> {
  return requestJson<{ settlement: SettlementDto; balances: ParticipantBalanceDto[] }>('/settlements', {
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
  const data = await requestJson<{ settlement: SettlementDto }>(`/settlements/${settlementId}/my-account`, {
    method: 'PATCH',
    body: { financialAccountId },
    csrfTokenOverride,
  });
  return data.settlement;
}
