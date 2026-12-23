import {
  ANONYMIZED_USER_LABEL,
  calculateProportionalRefundCents,
  isAnonymizedPlaceholderEmail,
  type InvitationStatus,
  type ParticipantRole,
  type VisibilityScope,
} from '@bianchi-finance/shared';
import { asc, eq } from 'drizzle-orm';
import { recordAuditEntry } from '../../db/auditWriter.js';
import type { DbExecutor } from '../../db/client.js';
import { transactionShares, users, type StoredAuditShareDiff } from '../../db/schema.js';
import { LedgerHttpError } from '../ledger/ledgerFacade.js';

/**
 * Public cross-module facade in Sharing for applying proportional Refunds and validating
 * Owner Reimbursement headroom on shared expenses (ADR-0002 / CA-06 / DP-01).
 */
export async function applySharedExpenseAdjustmentInTx(
  tx: DbExecutor,
  params: {
    actorUserId: string;
    transactionId: string;
    kind: 'refund' | 'reimbursement';
    amountCents: number;
    grossAmountCents: number;
    existingRefundsCents: number;
    existingReimbursementsCents: number;
  },
): Promise<void> {
  const shareRows = await tx
    .select({
      id: transactionShares.id,
      participantUserId: transactionShares.participantUserId,
      participantName: users.name,
      invitedEmailNormalized: transactionShares.invitedEmailNormalized,
      role: transactionShares.role,
      visibilityScope: transactionShares.visibilityScope,
      invitationStatus: transactionShares.invitationStatus,
      shareAmountCents: transactionShares.shareAmountCents,
      confirmedShareAmountCents: transactionShares.confirmedShareAmountCents,
      refundedShareAmountCents: transactionShares.refundedShareAmountCents,
    })
    .from(transactionShares)
    .leftJoin(users, eq(transactionShares.participantUserId, users.id))
    .where(eq(transactionShares.transactionId, params.transactionId))
    .orderBy(asc(transactionShares.createdAt));

  if (params.kind === 'reimbursement') {
    const nonOwnerNetConfirmedCents = shareRows
      .filter(
        (s) =>
          s.role !== 'owner' &&
          (s.invitationStatus === 'accepted' || s.invitationStatus === 'pending_reconfirmation') &&
          s.confirmedShareAmountCents !== null,
      )
      .reduce(
        (sum, s) =>
          sum +
          Math.max(0, Number(s.confirmedShareAmountCents) - Number(s.refundedShareAmountCents)),
        0,
      );

    const ownerRemainingCents = Math.max(
      0,
      params.grossAmountCents -
        params.existingRefundsCents -
        nonOwnerNetConfirmedCents -
        params.existingReimbursementsCents,
    );

    if (params.amountCents > ownerRemainingCents) {
      throw new LedgerHttpError(
        400,
        'O reembolso não pode ultrapassar a sua cota líquida restante nesta despesa compartilhada.',
      );
    }
    return;
  }

  // kind === 'refund' on a shared expense:
  // Block proportional refund while any participant is pending_reconfirmation so DP-01 confirmed shares stay consistent.
  if (shareRows.some((s) => s.invitationStatus === 'pending_reconfirmation')) {
    throw new LedgerHttpError(
      409,
      'Há participantes aguardando reconfirmação de alteração nesta transação. Aguarde a reconfirmação antes de registrar um estorno proporcional.',
    );
  }

  // Allocate proportional refund only across non-declined shares (Owner absorbs declined shares' net burden).
  const eligibleRows = shareRows.filter((s) => s.invitationStatus !== 'declined');
  const declinedTotalCents = shareRows
    .filter((s) => s.invitationStatus === 'declined')
    .reduce(
      (sum, s) => sum + Math.max(0, Number(s.shareAmountCents) - Number(s.refundedShareAmountCents)),
      0,
    );

  const ownerIndex = Math.max(
    0,
    eligibleRows.findIndex((s) => s.role === 'owner'),
  );

  // Remaining net amounts per eligible participant (Owner's effective base includes any declined shares absorbed).
  const remainingNetWeights = eligibleRows.map((s, idx) => {
    const ownRemaining = Math.max(0, Number(s.shareAmountCents) - Number(s.refundedShareAmountCents));
    return idx === ownerIndex ? ownRemaining + declinedTotalCents : ownRemaining;
  });

  let proportionalRefunds: number[];
  try {
    proportionalRefunds = calculateProportionalRefundCents(
      params.amountCents,
      remainingNetWeights,
      ownerIndex,
    );
  } catch {
    throw new LedgerHttpError(
      400,
      'Não foi possível ratear proporcionalmente este valor de estorno entre as cotas restantes.',
    );
  }

  // Ensure applying this refund does not over-credit the Owner if an external Reimbursement was already recorded.
  const ownerRow = eligibleRows[ownerIndex];
  const ownerDeltaRefund = proportionalRefunds[ownerIndex] ?? 0;
  if (ownerRow && params.existingReimbursementsCents > 0) {
    const nonOwnerPostRefundConfirmedCents = eligibleRows
      .filter((s) => s.role !== 'owner' && s.invitationStatus === 'accepted')
      .reduce((sum, s) => {
        const idx = eligibleRows.indexOf(s);
        const delta = proportionalRefunds[idx] ?? 0;
        const confirmed = Number(s.confirmedShareAmountCents ?? s.shareAmountCents);
        return sum + Math.max(0, confirmed - (Number(s.refundedShareAmountCents) + delta));
      }, 0);
    const ownerPostRefundNetCents = Math.max(
      0,
      params.grossAmountCents -
        (params.existingRefundsCents + params.amountCents) -
        nonOwnerPostRefundConfirmedCents,
    );
    if (params.existingReimbursementsCents > ownerPostRefundNetCents) {
      throw new LedgerHttpError(
        409,
        'Este estorno reduziria sua cota líquida abaixo do reembolso já registrado nesta despesa compartilhada.',
      );
    }
  }

  // Cap Owner's refundedShareAmountCents at Owner's shareAmountCents when declined shares exist.
  const now = new Date();
  const auditShareDiffs: StoredAuditShareDiff[] = [];

  for (let i = 0; i < eligibleRows.length; i += 1) {
    const s = eligibleRows[i]!;
    const rawDelta = proportionalRefunds[i]!;
    const ownCap = Math.max(0, Number(s.shareAmountCents) - Number(s.refundedShareAmountCents));
    const deltaRefund = Math.min(rawDelta, ownCap);
    if (deltaRefund <= 0 && ownerDeltaRefund <= 0) continue;
    if (deltaRefund <= 0) continue;

    const prevNet = ownCap;
    const nextRefunded = Number(s.refundedShareAmountCents) + deltaRefund;
    const nextNet = Math.max(0, prevNet - deltaRefund);

    await tx
      .update(transactionShares)
      .set({
        refundedShareAmountCents: nextRefunded,
        updatedAt: now,
      })
      .where(eq(transactionShares.id, s.id));

    const isAnonymized =
      s.participantUserId === null && isAnonymizedPlaceholderEmail(s.invitedEmailNormalized);
    const hasAccepted = s.invitationStatus === 'accepted';
    auditShareDiffs.push({
      shareId: s.id,
      participantUserId: s.participantUserId,
      displayName: isAnonymized
        ? ANONYMIZED_USER_LABEL
        : hasAccepted
          ? (s.participantName ?? ANONYMIZED_USER_LABEL)
          : s.invitedEmailNormalized,
      ...(isAnonymized ? {} : { invitedEmail: s.invitedEmailNormalized }),
      role: s.role as ParticipantRole,
      visibilityScope: s.visibilityScope as VisibilityScope,
      shareAmountCentsBefore: prevNet,
      shareAmountCentsAfter: nextNet,
      statusBefore: s.invitationStatus as InvitationStatus,
      statusAfter: s.invitationStatus as InvitationStatus,
    });
  }

  const prevNetTotal = params.grossAmountCents - params.existingRefundsCents;
  const nextNetTotal = Math.max(0, prevNetTotal - params.amountCents);

  await recordAuditEntry(tx, {
    entityType: 'transaction',
    entityId: params.transactionId,
    transactionId: params.transactionId,
    actorUserId: params.actorUserId,
    action: 'refund_applied',
    changes: {
      totalAmountCents: { before: prevNetTotal, after: nextNetTotal },
      shares: auditShareDiffs,
    },
  });
}
