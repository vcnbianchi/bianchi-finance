import type { SharedTransactionOwnerViewDto, TransactionDto } from '@bianchi-finance/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setMemoryCsrfToken } from '../../../shared/api/index.js';
import { createJsonResponse, renderWithProviders } from '../../../test/renderWithProviders.js';
import { ShareTransactionDialog } from './ShareTransactionDialog.js';

const EXPENSE_TX: TransactionDto = {
  id: '11111111-1111-4111-8111-111111111111',
  type: 'expense',
  description: 'Pizza com Amigos',
  amountCents: 10000,
  currencyCode: 'BRL',
  occurredOn: '2026-04-12',
  financialAccountId: '22222222-2222-4222-8222-222222222222',
  destinationFinancialAccountId: null,
  creditCardId: null,
  statementId: null,
  categoryId: null,
  installmentPurchaseId: null,
  installmentNumber: null,
  totalInstallments: null,
  importedDocumentId: null,
  splitRule: null,
  version: 1,
  createdAt: '2026-04-12T10:00:00.000Z',
  updatedAt: '2026-04-12T10:00:00.000Z',
};

const OWNER_RESPONSE: SharedTransactionOwnerViewDto = {
  id: EXPENSE_TX.id,
  type: 'expense',
  description: EXPENSE_TX.description,
  occurredOn: EXPENSE_TX.occurredOn,
  currencyCode: 'BRL',
  sharedBy: { id: '33333333-3333-4333-8333-333333333333', name: 'Owner' },
  cancelledAt: null,
  cancellationReason: null,
  version: 2,
  createdAt: EXPENSE_TX.createdAt,
  updatedAt: EXPENSE_TX.updatedAt,
  totalAmountCents: 10000,
  splitRule: 'equal',
  viewerRole: 'owner',
  visibilityScope: 'full',
  myShare: {
    id: '44444444-4444-4444-8444-444444444444',
    shareAmountCents: 3334,
    confirmedShareAmountCents: 3334,
    sharePercentageBps: null,
    invitationStatus: 'accepted',
    needsReconfirmation: false,
    categoryId: null,
    privateNotes: null,
  },
  ownerPrivate: {
    financialAccountId: EXPENSE_TX.financialAccountId,
    creditCardId: null,
    statementId: null,
    importedDocumentId: null,
    categoryId: null,
    privateNotes: null,
  },
  participants: [
    {
      shareId: '44444444-4444-4444-8444-444444444444',
      displayName: 'Owner',
      role: 'owner',
      visibilityScope: 'full',
      invitationStatus: 'accepted',
      shareAmountCents: 3334,
      confirmedShareAmountCents: 3334,
      sharePercentageBps: null,
    },
    {
      shareId: '55555555-5555-4555-8555-555555555555',
      displayName: 'amigo1@exemplo.com',
      invitedEmail: 'amigo1@exemplo.com',
      role: 'viewer',
      visibilityScope: 'full',
      invitationStatus: 'pending',
      shareAmountCents: 3333,
      confirmedShareAmountCents: null,
      sharePercentageBps: null,
    },
    {
      shareId: '66666666-6666-4666-8666-666666666666',
      displayName: 'amigo2@exemplo.com',
      invitedEmail: 'amigo2@exemplo.com',
      role: 'viewer',
      visibilityScope: 'full',
      invitationStatus: 'pending',
      shareAmountCents: 3333,
      confirmedShareAmountCents: null,
      sharePercentageBps: null,
    },
  ],
};

describe('ShareTransactionDialog', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('computes exact cent remainder across 3 equal participants and posts share payload with Idempotency-Key', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onShared = vi.fn();
    setMemoryCsrfToken('csrf-share-dialog');

    const fetchMock = vi.fn().mockResolvedValue(createJsonResponse({ transaction: OWNER_RESPONSE }, 201));
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(<ShareTransactionDialog transaction={EXPENSE_TX} onClose={onClose} onShared={onShared} />);

    // Add a 2nd invited participant (3 total: Owner gets R$ 33,34; others get R$ 33,33)
    await user.click(screen.getByRole('button', { name: 'Adicionar participante' }));

    const emailInputs = screen.getAllByPlaceholderText('pessoa@exemplo.com');
    expect(emailInputs).toHaveLength(2);
    await user.type(emailInputs[0]!, 'amigo1@exemplo.com');
    await user.type(emailInputs[1]!, 'amigo2@exemplo.com');

    expect(screen.getByText(/33,34/)).toBeInTheDocument();
    expect(screen.getAllByText(/33,33/).length).toBeGreaterThanOrEqual(2);

    await user.click(screen.getByRole('button', { name: 'Enviar convites' }));

    await waitFor(() => {
      expect(onShared).toHaveBeenCalledTimes(1);
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`/transactions/${EXPENSE_TX.id}/share`);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBeTruthy();

    const sentBody = JSON.parse(String(init.body));
    expect(sentBody.splitRule).toBe('equal');
    expect(sentBody.ownerShareAmountCents).toBe(3334);
    expect(sentBody.participants).toEqual([
      expect.objectContaining({ email: 'amigo1@exemplo.com', shareAmountCents: 3333 }),
      expect.objectContaining({ email: 'amigo2@exemplo.com', shareAmountCents: 3333 }),
    ]);
  });
});
