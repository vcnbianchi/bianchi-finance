import type { InvitationStatus, ParticipantRole, VisibilityScope } from '@bianchi-finance/shared';
import { parseDbSafeIntCents } from '../../../../shared/infrastructure/database/moneyColumn.js';
import { TransactionShare } from '../../domain/entities/transactionShare.js';
import type { TransactionShareRecord } from '../schema.js';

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
      shareAmountCents: parseDbSafeIntCents(row.shareAmountCents),
      confirmedShareAmountCents:
        row.confirmedShareAmountCents !== null ? parseDbSafeIntCents(row.confirmedShareAmountCents) : null,
      refundedShareAmountCents: parseDbSafeIntCents(row.refundedShareAmountCents),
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
