import { ANONYMIZED_USER_LABEL } from '@bianchi-finance/shared';
import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../shared/domain/errors/domainError.js';
import { anonymizeAuditChanges } from '../audit/domain/services/auditAnonymizer.js';
import {
  authorizeSharedTransactionAccess,
  projectAuditEntries,
  projectShareInvitation,
  projectSharedTransaction,
  type AuditEntryProjectionSource,
  type ShareRecordWithUser,
  type SharedTransactionProjectionSource,
} from './domain/services/fieldProjector.js';
import {
  computeAutomaticRemainingSplit,
  validateSplitShares,
} from './domain/services/splitPolicy.js';
import { PercentageBps } from './domain/value-objects/percentageBps.js';
import { SplitAllocation } from './domain/value-objects/splitAllocation.js';

const NOW = new Date('2026-06-15T12:00:00.000Z');

function buildFixture(): SharedTransactionProjectionSource {
  const shares: ShareRecordWithUser[] = [
    {
      id: 'share-owner',
      transactionId: 'tx-1',
      ownerUserId: 'user-owner',
      participantUserId: 'user-owner',
      participantName: 'Alice Owner',
      invitedEmailNormalized: 'alice@example.com',
      role: 'owner',
      visibilityScope: 'full',
      invitationStatus: 'accepted',
      shareAmountCents: 6000,
      confirmedShareAmountCents: 6000,
      refundedShareAmountCents: 0,
      sharePercentageBps: 6000,
      categoryId: 'cat-owner',
      privateNotes: 'Nota secreta da Alice',
      createdAt: NOW,
    },
    {
      id: 'share-editor',
      transactionId: 'tx-1',
      ownerUserId: 'user-owner',
      participantUserId: 'user-editor',
      participantName: 'Bob Editor',
      invitedEmailNormalized: 'bob@example.com',
      role: 'editor',
      visibilityScope: 'full',
      invitationStatus: 'accepted',
      shareAmountCents: 2500,
      confirmedShareAmountCents: 2500,
      refundedShareAmountCents: 500,
      sharePercentageBps: 2500,
      categoryId: 'cat-bob',
      privateNotes: 'Nota do Bob',
      createdAt: NOW,
    },
    {
      id: 'share-restricted',
      transactionId: 'tx-1',
      ownerUserId: 'user-owner',
      participantUserId: 'user-restricted',
      participantName: 'Carol Viewer',
      invitedEmailNormalized: 'carol@example.com',
      role: 'viewer',
      visibilityScope: 'restricted',
      invitationStatus: 'accepted',
      shareAmountCents: 1000,
      confirmedShareAmountCents: 1000,
      refundedShareAmountCents: 0,
      sharePercentageBps: 1000,
      categoryId: null,
      privateNotes: null,
      createdAt: NOW,
    },
    {
      id: 'share-pending',
      transactionId: 'tx-1',
      ownerUserId: 'user-owner',
      participantUserId: 'user-pending',
      participantName: 'Dave Registered But Pending',
      invitedEmailNormalized: 'dave@example.com',
      role: 'viewer',
      visibilityScope: 'full',
      invitationStatus: 'pending',
      shareAmountCents: 500,
      confirmedShareAmountCents: null,
      refundedShareAmountCents: 0,
      sharePercentageBps: 500,
      categoryId: null,
      privateNotes: null,
      createdAt: NOW,
    },
  ];

  return {
    id: 'tx-1',
    ownerUserId: 'user-owner',
    ownerName: 'Alice Owner',
    type: 'expense',
    description: 'Jantar de Equipe',
    amountCents: 10000,
    currencyCode: 'BRL',
    occurredOn: '2026-06-15',
    splitRule: 'percentage',
    financialAccountId: 'acc-owner',
    creditCardId: null,
    statementId: null,
    importedDocumentId: 'doc-secret',
    categoryId: 'cat-owner',
    privateNotes: 'Nota secreta da Alice',
    installmentPurchaseId: null,
    cancelledAt: null,
    cancellationReason: null,
    createdAt: NOW,
    updatedAt: NOW,
    shares,
  };
}

describe('TransactionShares Domain — Tactical DDD Value Objects (PercentageBps & SplitAllocation)', () => {
  it('validates PercentageBps bounds (1..9999 integer basis points)', () => {
    const half = PercentageBps.create(5000);
    expect(half.toNumber()).toBe(5000);
    expect(half.toPercentString()).toBe('50.00%');
    expect(half.equals(PercentageBps.create(5000))).toBe(true);

    expect(() => PercentageBps.create(0)).toThrow(ValidationError);
    expect(() => PercentageBps.create(10000)).toThrow(ValidationError);
    expect(() => PercentageBps.create(12.5)).toThrow(ValidationError);
  });

  it('enforces exact cent and percentage conservation inside SplitAllocation', () => {
    const pctAlloc = SplitAllocation.create(10000, 'percentage', [
      { shareAmountCents: 6000, sharePercentageBps: 6000 },
      { shareAmountCents: 4000, sharePercentageBps: 4000 },
    ]);
    expect(pctAlloc.items).toHaveLength(2);
    expect(pctAlloc.items[0]!.sharePercentageBps).toBe(6000);

    expect(() =>
      SplitAllocation.create(10000, 'percentage', [
        { shareAmountCents: 6000, sharePercentageBps: 5000 },
        { shareAmountCents: 4000, sharePercentageBps: 4000 },
      ]),
    ).toThrow(/100,00%/i);

    expect(() =>
      SplitAllocation.create(10000, 'percentage', [
        { shareAmountCents: 7000, sharePercentageBps: 6000 },
        { shareAmountCents: 3000, sharePercentageBps: 4000 },
      ]),
    ).toThrow(/percentuais informados/i);
  });
});

describe('TransactionShares Domain — Authorizer & FieldProjector (SEC-04)', () => {
  it('authorizes active participants and denies pending, declined, or unrelated users', () => {
    const source = buildFixture();
    expect(authorizeSharedTransactionAccess('user-owner', source.shares)).toMatchObject({
      role: 'owner',
      canEditSharedFields: true,
      canManageParticipants: true,
    });
    expect(authorizeSharedTransactionAccess('user-editor', source.shares)).toMatchObject({
      role: 'editor',
      canEditSharedFields: true,
      canManageParticipants: false,
    });
    expect(authorizeSharedTransactionAccess('user-restricted', source.shares)).toMatchObject({
      role: 'viewer',
      visibilityScope: 'restricted',
      canEditSharedFields: false,
      canManageParticipants: false,
    });
    expect(authorizeSharedTransactionAccess('user-pending', source.shares)).toBeNull();
    expect(authorizeSharedTransactionAccess('user-stranger', source.shares)).toBeNull();
  });

  it('strictly whitelists fields per role and visibilityScope without leaking ownerPrivate or pending emails', () => {
    const source = buildFixture();

    const ownerAccess = authorizeSharedTransactionAccess('user-owner', source.shares)!;
    const ownerView = projectSharedTransaction(ownerAccess, source);
    expect(ownerView.viewerRole).toBe('owner');
    if (ownerView.viewerRole === 'owner') {
      expect(ownerView.ownerPrivate.financialAccountId).toBe('acc-owner');
      expect(ownerView.ownerPrivate.importedDocumentId).toBe('doc-secret');
      const pendingPart = ownerView.participants.find((p) => p.shareId === 'share-pending')!;
      expect(pendingPart.displayName).toBe('dave@example.com');
      expect(pendingPart.invitedEmail).toBe('dave@example.com');
    }

    const editorAccess = authorizeSharedTransactionAccess('user-editor', source.shares)!;
    const editorView = projectSharedTransaction(editorAccess, source);
    expect('ownerPrivate' in editorView).toBe(false);
    expect(editorView.myShare.netShareAmountCents).toBe(2000);
    if ('participants' in editorView) {
      const pendingPart = editorView.participants.find((p) => p.shareId === 'share-pending')!;
      expect(pendingPart.displayName).toBe('Participante convidado');
      expect('invitedEmail' in pendingPart).toBe(false);
    }

    const restrictedAccess = authorizeSharedTransactionAccess('user-restricted', source.shares)!;
    const restrictedView = projectSharedTransaction(restrictedAccess, source);
    expect('ownerPrivate' in restrictedView).toBe(false);
    expect('totalAmountCents' in restrictedView).toBe(false);
    expect('splitRule' in restrictedView).toBe(false);
    expect('participants' in restrictedView).toBe(false);
    expect('sharePercentageBps' in restrictedView.myShare).toBe(false);
    expect(restrictedView.myShare.shareAmountCents).toBe(1000);

    const restrictedInvite = projectShareInvitation(
      { ...source.shares[2]!, invitationStatus: 'pending' },
      source,
    );
    expect('totalAmountCents' in restrictedInvite).toBe(false);
    expect('participants' in restrictedInvite).toBe(false);
    expect(restrictedInvite.myShareAmountCents).toBe(1000);
  });

  it('projects Audit Entries safely without leaking PDF provenance, ownerPrivate, or third-party details to restricted viewers', () => {
    const source = buildFixture();
    const entries: AuditEntryProjectionSource[] = [
      {
        id: 'a-import',
        action: 'imported_transaction_created',
        actorUserId: 'user-owner',
        actorName: 'Alice Owner',
        changes: { ownerPrivate: { importedDocumentId: { before: null, after: 'doc-secret' } } },
        createdAt: NOW,
      },
      {
        id: 'a-remove',
        action: 'participant_removed',
        actorUserId: 'user-editor',
        actorName: 'Bob Editor',
        changes: {
          totalAmountCents: { before: 10000, after: 10000 },
          removedParticipant: {
            shareId: 'share-pending',
            participantUserId: 'user-pending',
            displayName: 'dave@example.com',
            shareAmountCentsBefore: 500,
          },
          shares: [
            {
              shareId: 'share-restricted',
              participantUserId: 'user-restricted',
              displayName: 'Carol Viewer',
              role: 'viewer',
              visibilityScope: 'restricted',
              shareAmountCentsBefore: 1000,
              shareAmountCentsAfter: 1500,
              sharePercentageBpsBefore: 1000,
              sharePercentageBpsAfter: 1500,
            },
          ],
        },
        createdAt: NOW,
      },
    ];

    const restrictedAccess = authorizeSharedTransactionAccess('user-restricted', source.shares)!;
    const restrictedAudit = projectAuditEntries(restrictedAccess, source, entries);
    expect(restrictedAudit).toHaveLength(1);
    expect(restrictedAudit[0]!.action).toBe('shared_updated');
    expect(restrictedAudit[0]!.actorDisplayName).toBe('Participante autorizado');
    expect(restrictedAudit[0]!.changes.totalAmountCents).toBeUndefined();
    expect(restrictedAudit[0]!.changes.removedParticipant).toBeUndefined();
    expect(restrictedAudit[0]!.changes.shares).toHaveLength(1);
    expect(restrictedAudit[0]!.changes.shares![0]!.sharePercentageBpsAfter).toBeUndefined();

    const editorAccess = authorizeSharedTransactionAccess('user-editor', source.shares)!;
    const editorAudit = projectAuditEntries(editorAccess, source, entries);
    expect(editorAudit).toHaveLength(1);
    expect(editorAudit[0]!.changes.removedParticipant?.displayName).toBe('Participante convidado');
  });
});

describe('TransactionShares Domain — Split Policy & Audit PII Scrubbing', () => {
  it('validates exact split sums and computes automatic remaining splits accurately', () => {
    expect(() =>
      validateSplitShares(1000, 'equal', [
        { shareAmountCents: 334, sharePercentageBps: null },
        { shareAmountCents: 333, sharePercentageBps: null },
        { shareAmountCents: 333, sharePercentageBps: null },
      ]),
    ).not.toThrow();

    expect(() =>
      validateSplitShares(1000, 'fixed_amount', [
        { shareAmountCents: 500, sharePercentageBps: null },
        { shareAmountCents: 499, sharePercentageBps: null },
      ]),
    ).toThrow(/soma das cotas/i);

    const remaining = computeAutomaticRemainingSplit(
      1000,
      'equal',
      { id: 's-3', role: 'viewer', shareAmountCents: 333, sharePercentageBps: null },
      [
        { id: 's-owner', role: 'owner', shareAmountCents: 334, sharePercentageBps: null },
        { id: 's-2', role: 'editor', shareAmountCents: 333, sharePercentageBps: null },
      ],
    );
    expect(remaining.map((r) => r.shareAmountCents)).toEqual([500, 500]);
  });

  it('scrubs deleted user PII from audit changes cleanly', () => {
    const { changed, next } = anonymizeAuditChanges(
      {
        ownerPrivate: { financialAccountId: { before: 'acc-1', after: 'acc-2' } },
        shares: [
          {
            shareId: 's1',
            participantUserId: 'u-del',
            displayName: 'Alice Secret',
            invitedEmail: 'alice@example.com',
            role: 'owner',
            visibilityScope: 'full',
            shareAmountCentsBefore: null,
            shareAmountCentsAfter: 5000,
          },
        ],
      },
      'u-del',
      'alice secret',
      'alice@example.com',
      true,
    );

    expect(changed).toBe(true);
    expect(next.ownerPrivate).toBeUndefined();
    expect(next.shares![0]!.displayName).toBe(ANONYMIZED_USER_LABEL);
    expect(next.shares![0]!.participantUserId).toBeNull();
    expect(next.shares![0]!.invitedEmail).toBeUndefined();
  });
});
