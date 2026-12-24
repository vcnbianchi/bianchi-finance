import { describe, expect, it } from 'vitest';
import {
  authorizeSharedTransactionAccess,
  projectAuditEntries,
  projectShareInvitation,
  projectSharedTransaction,
  type AuditEntryProjectionSource,
  type SharedTransactionProjectionSource,
} from './fieldProjector.js';
import { SharingHttpError, validateSplitShares } from './sharingService.js';

function createProjectionFixture(): SharedTransactionProjectionSource {
  const now = new Date('2026-03-10T12:00:00.000Z');
  return {
    id: 'tx-1',
    ownerUserId: 'user-alice',
    ownerName: 'Alice Owner',
    type: 'expense',
    description: 'Jantar Compartilhado',
    amountCents: 10000,
    currencyCode: 'BRL',
    occurredOn: '2026-03-10',
    splitRule: 'fixed_amount',
    financialAccountId: 'acct-alice-secret',
    creditCardId: 'card-alice-secret',
    statementId: 'stmt-alice-secret',
    importedDocumentId: 'doc-alice-secret',
    categoryId: 'cat-alice-secret',
    privateNotes: 'Nota ultra secreta da Alice',
    installmentPurchaseId: null,
    cancelledAt: null,
    cancellationReason: null,
    createdAt: now,
    updatedAt: now,
    shares: [
      {
        id: 'share-alice',
        transactionId: 'tx-1',
        ownerUserId: 'user-alice',
        participantUserId: 'user-alice',
        participantName: 'Alice Owner',
        invitedEmailNormalized: 'alice@example.com',
        role: 'owner',
        visibilityScope: 'full',
        invitationStatus: 'accepted',
        shareAmountCents: 4000,
        confirmedShareAmountCents: 4000,
        refundedShareAmountCents: 0,
        sharePercentageBps: null,
        categoryId: 'cat-alice-secret',
        privateNotes: 'Nota ultra secreta da Alice',
        createdAt: now,
      },
      {
        id: 'share-bob',
        transactionId: 'tx-1',
        ownerUserId: 'user-alice',
        participantUserId: 'user-bob',
        participantName: 'Bob Editor',
        invitedEmailNormalized: 'bob@example.com',
        role: 'editor',
        visibilityScope: 'full',
        invitationStatus: 'accepted',
        shareAmountCents: 3000,
        confirmedShareAmountCents: 3000,
        refundedShareAmountCents: 0,
        sharePercentageBps: null,
        categoryId: 'cat-bob-private',
        privateNotes: 'Nota privada do Bob',
        createdAt: now,
      },
      {
        id: 'share-carol',
        transactionId: 'tx-1',
        ownerUserId: 'user-alice',
        participantUserId: 'user-carol',
        participantName: 'Carol Viewer',
        invitedEmailNormalized: 'carol@example.com',
        role: 'viewer',
        visibilityScope: 'restricted',
        invitationStatus: 'accepted',
        shareAmountCents: 2000,
        confirmedShareAmountCents: 2000,
        refundedShareAmountCents: 0,
        sharePercentageBps: null,
        categoryId: 'cat-carol-private',
        privateNotes: 'Nota privada da Carol',
        createdAt: now,
      },
      {
        id: 'share-viewer-full',
        transactionId: 'tx-1',
        ownerUserId: 'user-alice',
        participantUserId: 'user-erin',
        participantName: 'Erin FullViewer',
        invitedEmailNormalized: 'erin@example.com',
        role: 'viewer',
        visibilityScope: 'full',
        invitationStatus: 'accepted',
        shareAmountCents: 1000,
        confirmedShareAmountCents: 1000,
        refundedShareAmountCents: 0,
        sharePercentageBps: null,
        categoryId: 'cat-erin-private',
        privateNotes: 'Nota privada da Erin',
        createdAt: now,
      },
      {
        id: 'share-pending',
        transactionId: 'tx-1',
        ownerUserId: 'user-alice',
        participantUserId: 'user-dave',
        participantName: 'Dave Registered Secret Name',
        invitedEmailNormalized: 'dave@example.com',
        role: 'viewer',
        visibilityScope: 'full',
        invitationStatus: 'pending',
        shareAmountCents: 1000,
        confirmedShareAmountCents: null,
        refundedShareAmountCents: 0,
        sharePercentageBps: null,
        categoryId: null,
        privateNotes: null,
        createdAt: now,
      },
    ],
  };
}

describe('Authorizer, Field Projector & Split Rule validation (TASK-009 / SEC-04)', () => {
  it('enforces exact field whitelisting for Owner, Editor, Viewer (full), and Viewer (restricted)', () => {
    const source = createProjectionFixture();

    // Owner view: includes ownerPrivate, anti-enumeration hides pending registered name ("Dave Registered Secret Name").
    const ownerAccess = authorizeSharedTransactionAccess('user-alice', source.shares)!;
    expect(ownerAccess.canEditSharedFields).toBe(true);
    const ownerDto = projectSharedTransaction(ownerAccess, source);
    const ownerJson = JSON.stringify(ownerDto);
    expect(ownerDto.viewerRole).toBe('owner');
    expect(ownerJson).toContain('acct-alice-secret');
    expect(ownerJson).not.toContain('Dave Registered Secret Name');
    expect(ownerJson).not.toContain('Nota privada do Bob');
    expect(ownerJson).not.toContain('cat-bob-private');

    // Editor view: sees totalAmountCents and participants, ZERO Owner private fields or other participants' private notes.
    const editorAccess = authorizeSharedTransactionAccess('user-bob', source.shares)!;
    expect(editorAccess.canEditSharedFields).toBe(true);
    const editorDto = projectSharedTransaction(editorAccess, source);
    const editorJson = JSON.stringify(editorDto);
    expect(editorDto.viewerRole).toBe('editor');
    expect('totalAmountCents' in editorDto).toBe(true);
    expect('ownerPrivate' in editorDto).toBe(false);
    expect('financialAccountId' in editorDto).toBe(false);
    expect('creditCardId' in editorDto).toBe(false);
    expect('importedDocumentId' in editorDto).toBe(false);
    expect(editorJson).not.toContain('acct-alice-secret');
    expect(editorJson).not.toContain('card-alice-secret');
    expect(editorJson).not.toContain('stmt-alice-secret');
    expect(editorJson).not.toContain('doc-alice-secret');
    expect(editorJson).not.toContain('cat-alice-secret');
    expect(editorJson).not.toContain('Nota ultra secreta da Alice');
    expect(editorJson).not.toContain('Nota privada da Carol');
    expect(editorJson).not.toContain('Dave Registered Secret Name');
    expect(editorDto.myShare.privateNotes).toBe('Nota privada do Bob');

    // Accepted Viewer (full) view: sees totalAmountCents and participants, cannot edit shared fields, ZERO Owner private fields.
    const fullViewerAccess = authorizeSharedTransactionAccess('user-erin', source.shares)!;
    expect(fullViewerAccess.canEditSharedFields).toBe(false);
    const fullViewerDto = projectSharedTransaction(fullViewerAccess, source);
    const fullViewerJson = JSON.stringify(fullViewerDto);
    expect(fullViewerDto.viewerRole).toBe('viewer');
    expect(fullViewerDto.visibilityScope).toBe('full');
    expect('totalAmountCents' in fullViewerDto).toBe(true);
    expect('participants' in fullViewerDto).toBe(true);
    expect('ownerPrivate' in fullViewerDto).toBe(false);
    expect(fullViewerJson).not.toContain('acct-alice-secret');
    expect(fullViewerJson).not.toContain('doc-alice-secret');
    expect(fullViewerJson).not.toContain('Nota ultra secreta da Alice');
    expect(fullViewerDto.myShare.privateNotes).toBe('Nota privada da Erin');

    // Restricted Viewer view: ONLY description, date, sharedBy, and own share; ZERO totalAmountCents, splitRule, participants, or Owner fields.
    const restrictedAccess = authorizeSharedTransactionAccess('user-carol', source.shares)!;
    expect(restrictedAccess.canEditSharedFields).toBe(false);
    const restrictedDto = projectSharedTransaction(restrictedAccess, source);
    const restrictedJson = JSON.stringify(restrictedDto);
    expect(restrictedDto.viewerRole).toBe('viewer');
    expect(restrictedDto.visibilityScope).toBe('restricted');
    expect(restrictedDto.myShare.shareAmountCents).toBe(2000);
    expect('totalAmountCents' in restrictedDto).toBe(false);
    expect('splitRule' in restrictedDto).toBe(false);
    expect('participants' in restrictedDto).toBe(false);
    expect('sharePercentageBps' in restrictedDto.myShare).toBe(false);
    expect('ownerPrivate' in restrictedDto).toBe(false);
    expect(restrictedJson).not.toContain('10000');
    expect(restrictedJson).not.toContain('Bob Editor');
    expect(restrictedJson).not.toContain('acct-alice-secret');
    expect(restrictedJson).not.toContain('doc-alice-secret');
    expect(restrictedJson).not.toContain('Nota ultra secreta da Alice');

    // Pending invitee and unrelated user are denied access (null -> 404).
    expect(authorizeSharedTransactionAccess('user-dave', source.shares)).toBeNull();
    expect(authorizeSharedTransactionAccess('user-stranger', source.shares)).toBeNull();

    // Pending Share Invitation respects visibilityScope too.
    const pendingShare = source.shares.find((s) => s.id === 'share-pending')!;
    const pendingFullInv = projectShareInvitation(pendingShare, source);
    expect(pendingFullInv.visibilityScope).toBe('full');
    expect(JSON.stringify(pendingFullInv)).not.toContain('acct-alice-secret');
    expect(JSON.stringify(pendingFullInv)).not.toContain('doc-alice-secret');

    const pendingRestrictedInv = projectShareInvitation(
      { ...source.shares[2]!, invitationStatus: 'pending' },
      source,
    );
    expect(pendingRestrictedInv.visibilityScope).toBe('restricted');
    expect('totalAmountCents' in pendingRestrictedInv).toBe(false);
    expect('participants' in pendingRestrictedInv).toBe(false);
  });

  it('validates equal, fixed_amount, and percentage Split Rules in exact integer cents', () => {
    // Equal split with remainder moved to participant
    expect(() =>
      validateSplitShares(10000, 'equal', [
        { shareAmountCents: 3333, sharePercentageBps: null },
        { shareAmountCents: 3334, sharePercentageBps: null },
        { shareAmountCents: 3333, sharePercentageBps: null },
      ]),
    ).not.toThrow();

    // Equal split with wrong sum -> rejected
    expect(() =>
      validateSplitShares(10000, 'equal', [
        { shareAmountCents: 3333, sharePercentageBps: null },
        { shareAmountCents: 3333, sharePercentageBps: null },
        { shareAmountCents: 3333, sharePercentageBps: null },
      ]),
    ).toThrow(SharingHttpError);

    // Percentage split summing to 10000 bps and exact cents -> valid
    expect(() =>
      validateSplitShares(10001, 'percentage', [
        { shareAmountCents: 5001, sharePercentageBps: 5000 },
        { shareAmountCents: 5000, sharePercentageBps: 5000 },
      ]),
    ).not.toThrow();

    // Percentage split summing to 9999 bps -> rejected
    expect(() =>
      validateSplitShares(10000, 'percentage', [
        { shareAmountCents: 5000, sharePercentageBps: 5000 },
        { shareAmountCents: 5000, sharePercentageBps: 4999 },
      ]),
    ).toThrow(SharingHttpError);
  });

  it('strictly projects Audit Entry diffs per role/visibility without leaking Owner private fields or restricted totals (TASK-010 / SEC-04)', () => {
    const source = createProjectionFixture();
    const now = new Date('2026-03-10T15:00:00.000Z');
    const rawEntries: AuditEntryProjectionSource[] = [
      {
        id: 'audit-owner-private',
        action: 'shared_updated',
        actorUserId: 'user-alice',
        actorName: 'Alice Owner',
        changes: {
          ownerPrivate: {
            categoryId: { before: 'cat-old', after: 'cat-alice-secret' },
            financialAccountId: { before: null, after: 'acct-alice-secret' },
            privateNotesChanged: true,
          },
        },
        createdAt: now,
      },
      {
        id: 'audit-split-update',
        action: 'shared_updated',
        actorUserId: 'user-bob',
        actorName: 'Bob Editor',
        changes: {
          description: { before: 'Jantar', after: 'Jantar Compartilhado' },
          totalAmountCents: { before: 10000, after: 15000 },
          splitRule: { before: 'equal', after: 'percentage' },
          shares: [
            {
              shareId: 'share-alice',
              participantUserId: 'user-alice',
              displayName: 'Alice Owner',
              invitedEmail: 'alice@example.com',
              role: 'owner',
              visibilityScope: 'full',
              shareAmountCentsBefore: 4000,
              shareAmountCentsAfter: 7000,
              sharePercentageBpsBefore: 4000,
              sharePercentageBpsAfter: 4667,
            },
            {
              shareId: 'share-carol',
              participantUserId: 'user-carol',
              displayName: 'Carol Viewer',
              invitedEmail: 'carol@example.com',
              role: 'viewer',
              visibilityScope: 'restricted',
              shareAmountCentsBefore: 2000,
              shareAmountCentsAfter: 3000,
              sharePercentageBpsBefore: 2000,
              sharePercentageBpsAfter: 2000,
              statusBefore: 'accepted',
              statusAfter: 'pending_reconfirmation',
            },
          ],
          ownerPrivate: {
            importedDocumentId: { before: null, after: 'doc-alice-secret' },
          },
        },
        createdAt: now,
      },
      {
        id: 'audit-other-removed',
        action: 'participant_removed',
        actorUserId: 'user-alice',
        actorName: 'Alice Owner',
        changes: {
          removedParticipant: {
            shareId: 'share-viewer-full',
            participantUserId: 'user-erin',
            displayName: 'Erin FullViewer',
            shareAmountCentsBefore: 1000,
          },
          shares: [
            {
              shareId: 'share-alice',
              participantUserId: 'user-alice',
              displayName: 'Alice Owner',
              role: 'owner',
              visibilityScope: 'full',
              shareAmountCentsBefore: 7000,
              shareAmountCentsAfter: 8000,
            },
          ],
        },
        createdAt: now,
      },
    ];

    // Owner sees all 3 entries including ownerPrivate.
    const ownerAccess = authorizeSharedTransactionAccess('user-alice', source.shares)!;
    const ownerEntries = projectAuditEntries(ownerAccess, source, rawEntries);
    expect(ownerEntries).toHaveLength(3);
    expect(ownerEntries[0]!.changes.ownerPrivate?.financialAccountId?.after).toBe(
      'acct-alice-secret',
    );

    // Editor sees 2 entries (Owner-only private entry omitted) and ZERO ownerPrivate / invitedEmail.
    const editorAccess = authorizeSharedTransactionAccess('user-bob', source.shares)!;
    const editorEntries = projectAuditEntries(editorAccess, source, rawEntries);
    const editorJson = JSON.stringify(editorEntries);
    expect(editorEntries).toHaveLength(2);
    expect(editorJson).not.toContain('ownerPrivate');
    expect(editorJson).not.toContain('acct-alice-secret');
    expect(editorJson).not.toContain('doc-alice-secret');
    expect(editorJson).not.toContain('alice@example.com');
    expect(editorEntries[0]!.changes.totalAmountCents?.after).toBe(15000);

    // Restricted Viewer sees ONLY 1 entry (the one touching description & her own shareId),
    // with ZERO totalAmountCents, splitRule, ownerPrivate, removedParticipant, sharePercentageBps, or other participants' names/shares!
    const restrictedAccess = authorizeSharedTransactionAccess('user-carol', source.shares)!;
    const restrictedEntries = projectAuditEntries(restrictedAccess, source, rawEntries);
    const restrictedJson = JSON.stringify(restrictedEntries);
    expect(restrictedEntries).toHaveLength(1);
    expect(restrictedEntries[0]!.id).toBe('audit-split-update');
    expect(restrictedEntries[0]!.actorDisplayName).toBe('Participante autorizado');
    expect(restrictedEntries[0]!.changes.description?.after).toBe('Jantar Compartilhado');
    expect(restrictedEntries[0]!.changes.shares).toHaveLength(1);
    expect(restrictedEntries[0]!.changes.shares?.[0]?.shareAmountCentsBefore).toBe(2000);
    expect(restrictedEntries[0]!.changes.shares?.[0]?.shareAmountCentsAfter).toBe(3000);
    expect(restrictedJson).not.toContain('totalAmountCents');
    expect(restrictedJson).not.toContain('15000');
    expect(restrictedJson).not.toContain('splitRule');
    expect(restrictedJson).not.toContain('sharePercentageBps');
    expect(restrictedJson).not.toContain('ownerPrivate');
    expect(restrictedJson).not.toContain('removedParticipant');
    expect(restrictedJson).not.toContain('Bob Editor');
    expect(restrictedJson).not.toContain('Erin FullViewer');
    expect(restrictedJson).not.toContain('acct-alice-secret');
    expect(restrictedJson).not.toContain('doc-alice-secret');
  });

  it('projects refundedShareAmountCents, netShareAmountCents, and refund_applied Audit Entry without leaking restricted totals (TASK-012 / SEC-04)', () => {
    const source = createProjectionFixture();
    source.shares[2]!.refundedShareAmountCents = 500; // Carol's 2000 share has 500 refunded -> net 1500
    const restrictedAccess = authorizeSharedTransactionAccess('user-carol', source.shares)!;
    const restrictedDto = projectSharedTransaction(restrictedAccess, source);
    expect(restrictedDto.myShare.refundedShareAmountCents).toBe(500);
    expect(restrictedDto.myShare.netShareAmountCents).toBe(1500);

    const audit = projectAuditEntries(restrictedAccess, source, [
      {
        id: 'audit-refund',
        action: 'refund_applied',
        actorUserId: 'user-alice',
        actorName: 'Alice Owner',
        changes: {
          totalAmountCents: { before: 10000, after: 7500 },
          shares: [
            {
              shareId: 'share-alice',
              participantUserId: 'user-alice',
              displayName: 'Alice Owner',
              role: 'owner',
              visibilityScope: 'full',
              shareAmountCentsBefore: 4000,
              shareAmountCentsAfter: 3000,
            },
            {
              shareId: 'share-carol',
              participantUserId: 'user-carol',
              displayName: 'Carol Viewer',
              role: 'viewer',
              visibilityScope: 'restricted',
              shareAmountCentsBefore: 2000,
              shareAmountCentsAfter: 1500,
            },
          ],
        },
        createdAt: new Date('2026-03-11T12:00:00.000Z'),
      },
    ]);
    expect(audit).toHaveLength(1);
    expect(audit[0]!.action).toBe('refund_applied');
    expect(audit[0]!.changes.shares).toHaveLength(1);
    expect(audit[0]!.changes.shares?.[0]?.shareAmountCentsAfter).toBe(1500);
    expect(JSON.stringify(audit)).not.toContain('totalAmountCents');
    expect(JSON.stringify(audit)).not.toContain('7500');
    expect(JSON.stringify(audit)).not.toContain('share-alice');
  });
});
