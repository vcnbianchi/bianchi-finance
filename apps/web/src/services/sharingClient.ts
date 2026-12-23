import type {
  InvitableParticipantRole,
  ShareInvitationDto,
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
): Promise<SharedTransactionViewDto> {
  const data = await requestJson<{ transaction: SharedTransactionViewDto }>(
    `/transactions/${transactionId}/share`,
    {
      method: 'POST',
      body: payload,
      csrfTokenOverride,
    },
  );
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

export async function declineShareInvitation(
  shareId: string,
  csrfTokenOverride?: string | null,
): Promise<void> {
  await requestJson<{ status: 'declined'; shareId: string }>(
    `/share-invitations/${shareId}/decline`,
    {
      method: 'POST',
      body: {},
      csrfTokenOverride,
    },
  );
}

export async function listSharedTransactions(
  signal?: AbortSignal,
): Promise<SharedTransactionViewDto[]> {
  const data = await requestJson<{ transactions: SharedTransactionViewDto[] }>(
    '/shared-transactions',
    { signal },
  );
  return data.transactions;
}

export async function updateSharedTransactionFields(
  transactionId: string,
  payload: {
    description?: string;
    splitRule?: SplitRule;
    shares?: Array<{
      shareId: string;
      shareAmountCents: number;
      sharePercentageBps?: number | null;
    }>;
  },
  csrfTokenOverride?: string | null,
): Promise<SharedTransactionViewDto> {
  const data = await requestJson<{ transaction: SharedTransactionViewDto }>(
    `/shared-transactions/${transactionId}`,
    {
      method: 'PATCH',
      body: payload,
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
