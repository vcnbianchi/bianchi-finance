import type {
  InvitationStatus,
  ParticipantRole,
  VisibilityScope,
} from '@bianchi-finance/shared';
import { Settlement } from '../../domain/entities/settlement.js';
import { TransactionShare } from '../../domain/entities/transactionShare.js';
import type { SettlementRecord, TransactionShareRecord } from '../schema.js';

export class TransactionShareMapper {
  public static toDomain(row: TransactionShareRecord): TransactionShare {
    return TransactionShare.reconstitute({
      id: row.id,
      transactionId: row.transactionId,
      ownerUserId: row.ownerUserId,
      participantUserId: row.participantUserId,
      invitedEmailNormalized: row.invitedEmailNormalized,
      role: row.role as ParticipantRole,
      visibilityScope: row.visibilityScope as VisibilityScope,
      invitationStatus: row.invitationStatus as InvitationStatus,
      shareAmountCents: Number(row.shareAmountCents),
      confirmedShareAmountCents:
        row.confirmedShareAmountCents !== null ? Number(row.confirmedShareAmountCents) : null,
      refundedShareAmountCents: Number(row.refundedShareAmountCents ?? 0),
      sharePercentageBps: row.sharePercentageBps,
      currencyCode: row.currencyCode,
      categoryId: row.categoryId,
      privateNotes: row.privateNotes,
      respondedAt: row.respondedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}

export class SettlementMapper {
  public static toDomain(row: SettlementRecord): Settlement {
    return Settlement.reconstitute({
      id: row.id,
      payerUserId: row.payerUserId,
      receiverUserId: row.receiverUserId,
      transactionId: row.transactionId,
      amountCents: Number(row.amountCents),
      currencyCode: row.currencyCode,
      payerFinancialAccountId: row.payerFinancialAccountId,
      receiverFinancialAccountId: row.receiverFinancialAccountId,
      settledOn: row.settledOn,
      notes: row.notes,
      createdByUserId: row.createdByUserId,
      createdAt: row.createdAt,
    });
  }
}
