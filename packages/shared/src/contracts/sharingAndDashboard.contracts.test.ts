import { describe, expect, it } from 'vitest';
import { dashboardQuerySchema, dashboardResponseSchema } from './dashboard.js';
import {
  createSettlementBodySchema,
  createSettlementResponseSchema,
  sharedBalancesResponseSchema,
  updateSettlementAccountBodySchema,
} from './settlements.js';
import {
  respondShareInvitationResponseSchema,
  shareInvitationSchema,
  shareTransactionBodySchema,
  sharedAuditEntryListResponseSchema,
  sharedTransactionViewSchema,
  updateMyShareBodySchema,
  updateSharedFieldsBodySchema,
} from './transaction-shares.js';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const NOW_ISO = '2026-04-01T12:00:00.000Z';

describe('Transaction shares, settlements, and dashboard contracts', () => {
  it('validates share transaction inputs and rejects empty updates', () => {
    expect(
      shareTransactionBodySchema.safeParse({
        splitRule: 'equal',
        ownerShareAmountCents: 5000,
        participants: [
          {
            email: 'guest@example.com',
            role: 'viewer',
            visibilityScope: 'restricted',
            shareAmountCents: 5000,
          },
        ],
      }).success,
    ).toBe(true);

    expect(
      shareTransactionBodySchema.safeParse({
        splitRule: 'equal',
        ownerShareAmountCents: 5000,
        participants: [],
      }).success,
    ).toBe(false);

    expect(updateSharedFieldsBodySchema.safeParse({}).success).toBe(false);
    expect(updateSharedFieldsBodySchema.safeParse({ expectedVersion: 2 }).success).toBe(false);
    expect(updateSharedFieldsBodySchema.safeParse({ description: 'Jantar 2', expectedVersion: 2 }).success).toBe(true);
    expect(updateMyShareBodySchema.safeParse({}).success).toBe(false);
  });

  it('distinguishes owner, full participant, and restricted viewer projections without leaking fields', () => {
    const ownerView = sharedTransactionViewSchema.parse({
      id: UUID_1,
      type: 'expense',
      description: 'Jantar',
      occurredOn: '2026-04-01',
      currencyCode: 'BRL',
      totalAmountCents: 10000,
      splitRule: 'equal',
      sharedBy: { id: UUID_2, name: 'Ana' },
      viewerRole: 'owner',
      visibilityScope: 'full',
      myShare: {
        id: UUID_3,
        shareAmountCents: 5000,
        confirmedShareAmountCents: 5000,
        refundedShareAmountCents: 0,
        netShareAmountCents: 5000,
        sharePercentageBps: null,
        invitationStatus: 'accepted',
        needsReconfirmation: false,
        categoryId: null,
        privateNotes: 'nota',
      },
      ownerPrivate: {
        financialAccountId: UUID_2,
        creditCardId: null,
        statementId: null,
        importedDocumentId: null,
        categoryId: null,
        privateNotes: 'nota',
      },
      participants: [
        {
          shareId: UUID_3,
          displayName: 'Ana',
          invitedEmail: 'ana@example.com',
          role: 'owner',
          visibilityScope: 'full',
          invitationStatus: 'accepted',
          shareAmountCents: 5000,
          confirmedShareAmountCents: 5000,
          refundedShareAmountCents: 0,
          sharePercentageBps: null,
        },
      ],
      cancelledAt: null,
      cancellationReason: null,
      version: 1,
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
    });
    expect(ownerView.viewerRole).toBe('owner');

    const restrictedView = sharedTransactionViewSchema.parse({
      id: UUID_1,
      type: 'expense',
      description: 'Jantar',
      occurredOn: '2026-04-01',
      currencyCode: 'BRL',
      sharedBy: { id: UUID_2, name: 'Ana' },
      viewerRole: 'viewer',
      visibilityScope: 'restricted',
      myShare: {
        id: UUID_3,
        shareAmountCents: 5000,
        confirmedShareAmountCents: 5000,
        refundedShareAmountCents: 0,
        netShareAmountCents: 5000,
        invitationStatus: 'accepted',
        needsReconfirmation: false,
        categoryId: null,
        privateNotes: null,
      },
      cancelledAt: null,
      cancellationReason: null,
      version: 1,
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
    });
    expect(restrictedView.visibilityScope).toBe('restricted');

    // Invalid combination: restricted viewerRole as editor must fail
    expect(
      sharedTransactionViewSchema.safeParse({
        ...restrictedView,
        viewerRole: 'editor',
      }).success,
    ).toBe(false);

    // SEC-04 strictness: leaked totalAmountCents or ownerPrivate on restricted view must fail
    expect(
      sharedTransactionViewSchema.safeParse({
        ...restrictedView,
        totalAmountCents: 10000,
      }).success,
    ).toBe(false);
    expect(
      sharedTransactionViewSchema.safeParse({
        ...restrictedView,
        myShare: { ...restrictedView.myShare, sharePercentageBps: 5000 },
      }).success,
    ).toBe(false);

    // Discriminated unions for invitations and responses
    expect(
      shareInvitationSchema.parse({
        shareId: UUID_3,
        transactionId: UUID_1,
        type: 'expense',
        description: 'Jantar',
        occurredOn: '2026-04-01',
        currencyCode: 'BRL',
        sharedBy: { id: UUID_2, name: 'Ana' },
        role: 'viewer',
        visibilityScope: 'restricted',
        invitationStatus: 'pending',
        myShareAmountCents: 5000,
        createdAt: NOW_ISO,
      }).visibilityScope,
    ).toBe('restricted');

    expect(respondShareInvitationResponseSchema.parse({ status: 'declined', shareId: UUID_3 }).status).toBe('declined');

    expect(
      sharedAuditEntryListResponseSchema.parse({
        entries: [
          {
            id: UUID_1,
            action: 'transaction_shared',
            actorDisplayName: 'Ana',
            changes: {
              description: { before: 'A', after: 'B' },
              totalAmountCents: { before: 1000, after: 2000 },
            },
            createdAt: NOW_ISO,
          },
        ],
      }).entries,
    ).toHaveLength(1);
  });

  it('validates settlements and dashboard contracts', () => {
    expect(
      createSettlementBodySchema.safeParse({
        direction: 'pay',
        counterpartyUserId: UUID_1,
        amountCents: 5000,
        settledOn: '2026-04-01',
      }).success,
    ).toBe(true);
    expect(updateSettlementAccountBodySchema.parse({ financialAccountId: null })).toEqual({
      financialAccountId: null,
    });

    const settlement = {
      id: UUID_1,
      direction: 'pay' as const,
      counterpartyUserId: UUID_2,
      counterpartyName: 'Bruno',
      transactionId: null,
      amountCents: 5000,
      currencyCode: 'BRL',
      myFinancialAccountId: UUID_3,
      settledOn: '2026-04-01',
      notes: null,
      createdAt: NOW_ISO,
    };

    expect(
      createSettlementResponseSchema.parse({
        settlement,
        balances: [{ counterpartyUserId: UUID_2, counterpartyName: 'Bruno', netBalanceCents: 0, currencyCode: 'BRL' }],
      }).settlement.id,
    ).toBe(UUID_1);

    expect(
      sharedBalancesResponseSchema.parse({
        currencyCode: 'BRL',
        totalReceivableCents: 0,
        totalPayableCents: 5000,
        balances: [
          { counterpartyUserId: UUID_2, counterpartyName: 'Bruno', netBalanceCents: -5000, currencyCode: 'BRL' },
        ],
        settlements: [settlement],
      }).totalPayableCents,
    ).toBe(5000);

    expect(dashboardQuerySchema.safeParse({ year: '2026' }).success).toBe(false);
    expect(dashboardQuerySchema.parse({ year: '2026', month: '4' })).toEqual({ year: 2026, month: 4 });

    expect(
      dashboardResponseSchema.parse({
        referenceYear: 2026,
        referenceMonth: 4,
        currencyCode: 'BRL',
        consolidatedBalanceCents: 100000,
        accounts: [],
        monthlySummary: {
          totalIncomeCents: 200000,
          totalExpenseCents: 100000,
          netBalanceCents: 100000,
        },
        expensesByCategory: [
          { categoryId: null, categoryName: 'Sem categoria', totalExpenseCents: 100000, transactionCount: 2 },
        ],
        statements: [],
        totalStatementsExpensesCents: 0,
        totalStatementsRemainingCents: 0,
        participantBalances: [],
        totalReceivableCents: 0,
        totalPayableCents: 0,
      }).referenceMonth,
    ).toBe(4);
  });
});
