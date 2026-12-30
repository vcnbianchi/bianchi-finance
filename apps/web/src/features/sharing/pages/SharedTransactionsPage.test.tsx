import type {
  ShareInvitationListResponse,
  SharedBalancesResponse,
  SharedTransactionListResponse,
  SharedTransactionRestrictedViewerDto,
} from '@bianchi-finance/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setMemoryCsrfToken } from '../../../shared/api/index.js';
import { createJsonResponse, renderWithProviders } from '../../../test/renderWithProviders.js';
import { SharedTransactionsPage } from './SharedTransactionsPage.js';

const RESTRICTED_TX: SharedTransactionRestrictedViewerDto = {
  id: '11111111-1111-4111-8111-111111111111',
  type: 'expense',
  description: 'Jantar em Grupo',
  occurredOn: '2026-04-12',
  currencyCode: 'BRL',
  sharedBy: { id: '22222222-2222-4222-8222-222222222222', name: 'Carla Dona' },
  cancelledAt: null,
  cancellationReason: null,
  version: 2,
  createdAt: '2026-04-12T10:00:00.000Z',
  updatedAt: '2026-04-12T11:00:00.000Z',
  viewerRole: 'viewer',
  visibilityScope: 'restricted',
  myShare: {
    id: '33333333-3333-4333-8333-333333333333',
    shareAmountCents: 12000,
    confirmedShareAmountCents: 10000,
    invitationStatus: 'pending_reconfirmation',
    needsReconfirmation: true,
    categoryId: null,
    privateNotes: null,
  },
};

const INVITATIONS_RESPONSE: ShareInvitationListResponse = {
  invitations: [
    {
      shareId: '44444444-4444-4444-8444-444444444444',
      transactionId: '55555555-5555-4555-8555-555555555555',
      type: 'expense',
      description: 'Viagem Serra',
      occurredOn: '2026-04-15',
      currencyCode: 'BRL',
      sharedBy: { id: '22222222-2222-4222-8222-222222222222', name: 'Carla Dona' },
      invitationStatus: 'pending',
      myShareAmountCents: 15000,
      createdAt: '2026-04-15T10:00:00.000Z',
      role: 'viewer',
      visibilityScope: 'restricted',
    },
  ],
};

const BALANCES_RESPONSE: SharedBalancesResponse = {
  currencyCode: 'BRL',
  totalReceivableCents: 0,
  totalPayableCents: 10000,
  balances: [
    {
      counterpartyUserId: '22222222-2222-4222-8222-222222222222',
      counterpartyName: 'Carla Dona',
      netBalanceCents: -10000,
      currencyCode: 'BRL',
    },
  ],
  settlements: [],
};

describe('SharedTransactionsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('enforces Viewer (restricted) privacy, displays pending_reconfirmation diff, and handles invite accept + reconfirm', async () => {
    const user = userEvent.setup();
    setMemoryCsrfToken('csrf-sharing-test');

    let invitationsState: ShareInvitationListResponse = INVITATIONS_RESPONSE;
    let sharedTxsState: SharedTransactionListResponse = { transactions: [RESTRICTED_TX] };

    const fetchMock = vi.fn().mockImplementation((input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';

      if (url === '/share-invitations') return Promise.resolve(createJsonResponse(invitationsState));
      if (url === '/shared-transactions') return Promise.resolve(createJsonResponse(sharedTxsState));
      if (url === '/shared-balances') return Promise.resolve(createJsonResponse(BALANCES_RESPONSE));
      if (url.startsWith('/categories')) return Promise.resolve(createJsonResponse({ categories: [] }));
      if (url.startsWith('/accounts')) return Promise.resolve(createJsonResponse({ accounts: [] }));

      if (url === '/share-invitations/44444444-4444-4444-8444-444444444444/accept' && method === 'POST') {
        invitationsState = { invitations: [] };
        return Promise.resolve(
          createJsonResponse({
            status: 'accepted',
            transaction: {
              ...RESTRICTED_TX,
              id: '55555555-5555-4555-8555-555555555555',
              description: 'Viagem Serra',
              myShare: {
                ...RESTRICTED_TX.myShare,
                id: '44444444-4444-4444-8444-444444444444',
                shareAmountCents: 15000,
                confirmedShareAmountCents: 15000,
                invitationStatus: 'accepted',
                needsReconfirmation: false,
              },
            },
          }),
        );
      }

      if (url === '/shared-transactions/11111111-1111-4111-8111-111111111111/reconfirm' && method === 'POST') {
        const reconfirmed: SharedTransactionRestrictedViewerDto = {
          ...RESTRICTED_TX,
          version: 3,
          myShare: {
            ...RESTRICTED_TX.myShare,
            confirmedShareAmountCents: 12000,
            invitationStatus: 'accepted',
            needsReconfirmation: false,
          },
        };
        sharedTxsState = { transactions: [reconfirmed] };
        return Promise.resolve(createJsonResponse({ transaction: reconfirmed }));
      }

      return Promise.resolve(createJsonResponse({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(<SharedTransactionsPage />, { initialEntries: ['/shared'] });

    // Restricted viewer sees warning banner, own confirmed vs proposed share, and Visão restrita badge
    expect(await screen.findByText('Jantar em Grupo')).toBeInTheDocument();
    expect(screen.getAllByText('Visão restrita').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Aguardando reconfirmação')).toBeInTheDocument();
    expect(screen.getAllByText(/100,00/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/120,00/).length).toBeGreaterThanOrEqual(1);

    // Must never render Owner/Editor-only controls or total split metadata for restricted viewer
    expect(screen.queryByRole('button', { name: 'Editar divisão' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Total:/)).not.toBeInTheDocument();

    // Accept pending invitation
    await user.click(screen.getByRole('button', { name: 'Aceitar' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/share-invitations/44444444-4444-4444-8444-444444444444/accept',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    // Reconfirm modified share with expectedVersion
    await user.click(screen.getByRole('button', { name: 'Reconfirmar alteração' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/shared-transactions/11111111-1111-4111-8111-111111111111/reconfirm',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ expectedVersion: 2 }),
        }),
      );
    });
  });
});
