import { describe, expect, it } from 'vitest';
import {
  authorizeSharedTransactionAccess,
  projectShareInvitation,
  projectSharedTransaction,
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
});
