import {
  ANONYMIZED_USER_LABEL,
  type ShareableTransactionType,
  type SharedTransactionViewDto,
} from '@bianchi-finance/shared';
import { NotFoundError } from '../../../../shared/domain/errors/domainError.js';
import type { UserDirectoryPort } from '../../../auth/index.js';
import type {
  LedgerSharedTransactionSnapshot,
  LedgerSharingPort,
} from '../../../ledger/index.js';
import type { TransactionShare } from '../../domain/entities/transactionShare.js';
import type { TransactionShareRepository } from '../../domain/repositories/transactionShareRepository.js';
import {
  authorizeSharedTransactionAccess,
  projectSharedTransaction,
  type ShareRecordWithUser,
  type SharedTransactionAccess,
  type SharedTransactionProjectionSource,
} from '../../domain/services/fieldProjector.js';

export class SharedTransactionLoader {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly ledgerSharingPort: LedgerSharingPort,
    private readonly userDirectoryPort: UserDirectoryPort,
  ) {}

  /**
   * Builds SharedTransactionProjectionSource strictly for transactionIds where `actorUserId`
   * holds a share row (enforcing actorUserId scoping per docs/SECURITY.md §2.2).
   */
  public async loadSourcesForActor(
    actorUserId: string,
    transactionIds: readonly string[],
    preloadedTransactions?: Map<string, LedgerSharedTransactionSnapshot>,
  ): Promise<Map<string, SharedTransactionProjectionSource>> {
    const uniqueIds = Array.from(new Set(transactionIds));
    if (uniqueIds.length === 0) {
      return new Map();
    }

    const allShares = await this.shareRepository.findByTransactionIds(uniqueIds);
    const sharesByTxId = new Map<string, TransactionShare[]>();
    for (const share of allShares) {
      const list = sharesByTxId.get(share.transactionId) ?? [];
      list.push(share);
      sharesByTxId.set(share.transactionId, list);
    }

    const allowedTxIds = uniqueIds.filter((txId) => {
      const list = sharesByTxId.get(txId);
      return list ? list.some((s) => s.participantUserId === actorUserId) : false;
    });

    if (allowedTxIds.length === 0) {
      return new Map();
    }

    const txMap =
      preloadedTransactions ?? (await this.ledgerSharingPort.findTransactionsByIds(allowedTxIds));

    const userIdsToResolve = new Set<string>();
    for (const txId of allowedTxIds) {
      const tx = txMap.get(txId);
      if (tx?.ownerUserId) {
        userIdsToResolve.add(tx.ownerUserId);
      }
      for (const share of sharesByTxId.get(txId) ?? []) {
        if (share.participantUserId) {
          userIdsToResolve.add(share.participantUserId);
        }
      }
    }

    const usersById = await this.userDirectoryPort.findByIds(Array.from(userIdsToResolve));
    const result = new Map<string, SharedTransactionProjectionSource>();

    for (const txId of allowedTxIds) {
      const tx = txMap.get(txId);
      if (!tx || !tx.splitRule || (tx.type !== 'income' && tx.type !== 'expense')) {
        continue;
      }

      const sharesWithUsers: ShareRecordWithUser[] = (sharesByTxId.get(txId) ?? []).map((s) => ({
        id: s.id,
        transactionId: s.transactionId,
        ownerUserId: s.ownerUserId,
        participantUserId: s.participantUserId,
        participantName: s.participantUserId
          ? (usersById.get(s.participantUserId)?.name ?? null)
          : null,
        invitedEmailNormalized: s.invitedEmailNormalized,
        role: s.role,
        visibilityScope: s.visibilityScope,
        invitationStatus: s.invitationStatus,
        shareAmountCents: s.shareAmountCents,
        confirmedShareAmountCents: s.confirmedShareAmountCents,
        refundedShareAmountCents: s.refundedShareAmountCents,
        sharePercentageBps: s.sharePercentageBps,
        categoryId: s.categoryId,
        privateNotes: s.privateNotes,
        createdAt: s.createdAt,
      }));

      result.set(txId, {
        id: tx.id,
        ownerUserId: tx.ownerUserId,
        ownerName: tx.ownerUserId
          ? (usersById.get(tx.ownerUserId)?.name ?? ANONYMIZED_USER_LABEL)
          : ANONYMIZED_USER_LABEL,
        type: tx.type as ShareableTransactionType,
        description: tx.description,
        amountCents: tx.amountCents,
        currencyCode: tx.currencyCode,
        occurredOn: tx.occurredOn,
        splitRule: tx.splitRule,
        financialAccountId: tx.financialAccountId,
        creditCardId: tx.creditCardId,
        statementId: tx.statementId,
        importedDocumentId: tx.importedDocumentId,
        categoryId: tx.categoryId,
        privateNotes: tx.privateNotes,
        installmentPurchaseId: tx.installmentPurchaseId,
        cancelledAt: tx.cancelledAt,
        cancellationReason: tx.cancellationReason,
        createdAt: tx.createdAt,
        updatedAt: tx.updatedAt,
        shares: sharesWithUsers,
      });
    }

    return result;
  }

  /**
   * Consistent lock ordering: locks the parent `transactions` row first via LedgerSharingPort,
   * then verifies active participant share and returns authorized projection source.
   */
  public async lockAndAuthorize(
    actorUserId: string,
    transactionId: string,
  ): Promise<{
    source: SharedTransactionProjectionSource;
    access: SharedTransactionAccess;
  }> {
    const lockedTx = await this.ledgerSharingPort.lockTransactionForUpdate(transactionId);
    if (!lockedTx) {
      throw new NotFoundError(
        'Transação compartilhada não encontrada.',
        'SHARED_TRANSACTION_NOT_FOUND',
      );
    }

    const txMap = new Map<string, LedgerSharedTransactionSnapshot>([[lockedTx.id, lockedTx]]);
    const sources = await this.loadSourcesForActor(actorUserId, [transactionId], txMap);
    const source = sources.get(transactionId);
    if (!source) {
      throw new NotFoundError(
        'Transação compartilhada não encontrada.',
        'SHARED_TRANSACTION_NOT_FOUND',
      );
    }

    const access = authorizeSharedTransactionAccess(actorUserId, source.shares);
    if (!access) {
      throw new NotFoundError(
        'Transação compartilhada não encontrada.',
        'SHARED_TRANSACTION_NOT_FOUND',
      );
    }

    return { source, access };
  }

  public async loadAndProjectForActor(
    actorUserId: string,
    transactionId: string,
  ): Promise<SharedTransactionViewDto> {
    const sources = await this.loadSourcesForActor(actorUserId, [transactionId]);
    const source = sources.get(transactionId);
    if (!source) {
      throw new NotFoundError(
        'Transação compartilhada não encontrada.',
        'SHARED_TRANSACTION_NOT_FOUND',
      );
    }

    const access = authorizeSharedTransactionAccess(actorUserId, source.shares);
    if (!access) {
      throw new NotFoundError(
        'Transação compartilhada não encontrada.',
        'SHARED_TRANSACTION_NOT_FOUND',
      );
    }

    return projectSharedTransaction(access, source);
  }
}
