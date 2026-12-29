import {
  API_ERROR_CODES,
  isAnonymizedPlaceholderEmail,
  type InvitationStatus,
  type SharedAuditEntryDto,
  type SharedTransactionViewDto,
  type SplitRule,
} from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../../../shared/domain/errors/domainError.js';
import type { AuditLogPort, StoredAuditChanges, StoredAuditShareDiff } from '../../../audit/index.js';
import type { UserDirectoryPort } from '../../../auth/index.js';
import type { CategoryPort } from '../../../categories/index.js';
import type { StatementPort } from '../../../statements/index.js';
import type { TransactionPort } from '../../../transactions/index.js';
import type { TransactionShareRepository } from '../../domain/repositories/transactionShareRepository.js';
import {
  authorizeSharedTransactionAccess,
  projectAuditEntries,
  projectSharedTransaction,
} from '../../domain/services/fieldProjector.js';
import {
  computeAutomaticRemainingSplit,
  getAuditShareDisplayName,
  validateSplitShares,
} from '../../domain/services/splitPolicy.js';
import type { ParticipantRemovalGuardRegistry } from '../ports/participantRemovalGuardPort.js';
import type { SharedTransactionLoader } from '../services/sharedTransactionLoader.js';

export class ListSharedTransactionsUseCase {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly loader: SharedTransactionLoader,
  ) {}

  public async execute(actorUserId: string): Promise<SharedTransactionViewDto[]> {
    const activeShares = await this.shareRepository.findActiveByParticipant(actorUserId);
    if (activeShares.length === 0) {
      return [];
    }

    const sources = await this.loader.loadSourcesForActor(
      actorUserId,
      activeShares.map((s) => s.transactionId),
    );

    const sortedSources = Array.from(sources.values()).sort((a, b) => {
      const dateCmp = b.occurredOn.localeCompare(a.occurredOn);
      if (dateCmp !== 0) return dateCmp;
      return b.createdAt.getTime() - a.createdAt.getTime();
    });

    const views: SharedTransactionViewDto[] = [];
    for (const source of sortedSources) {
      const access = authorizeSharedTransactionAccess(actorUserId, source.shares);
      if (!access) continue;
      views.push(projectSharedTransaction(access, source));
    }

    return views;
  }
}

export class GetSharedTransactionUseCase {
  constructor(private readonly loader: SharedTransactionLoader) {}

  public async execute(actorUserId: string, transactionId: string): Promise<SharedTransactionViewDto> {
    return this.loader.loadAndProjectForActor(actorUserId, transactionId);
  }
}

export class ListSharedTransactionAuditUseCase {
  constructor(
    private readonly loader: SharedTransactionLoader,
    private readonly auditLogPort: AuditLogPort,
    private readonly userDirectoryPort: UserDirectoryPort,
  ) {}

  public async execute(actorUserId: string, transactionId: string): Promise<SharedAuditEntryDto[]> {
    const sources = await this.loader.loadSourcesForActor(actorUserId, [transactionId]);
    const source = sources.get(transactionId);
    if (!source) {
      throw new NotFoundError('Transação compartilhada não encontrada.', 'SHARED_TRANSACTION_NOT_FOUND');
    }

    const access = authorizeSharedTransactionAccess(actorUserId, source.shares);
    if (!access) {
      throw new NotFoundError('Transação compartilhada não encontrada.', 'SHARED_TRANSACTION_NOT_FOUND');
    }

    const auditEntries = await this.auditLogPort.findByTransactionId(source.id);
    const actorIds = auditEntries.map((e) => e.actorUserId).filter((id): id is string => id !== null);
    const usersById = await this.userDirectoryPort.findByIds(actorIds);

    return projectAuditEntries(
      access,
      source,
      auditEntries.map((entry) => ({
        id: entry.id ?? '',
        action: entry.action,
        actorUserId: entry.actorUserId,
        actorName: entry.actorUserId ? (usersById.get(entry.actorUserId)?.name ?? null) : null,
        changes: entry.changes,
        createdAt: entry.createdAt ?? new Date(),
      })),
    );
  }
}

export interface UpdateSharedFieldsInput {
  actorUserId: string;
  transactionId: string;
  description?: string;
  totalAmountCents?: number;
  splitRule?: SplitRule;
  shares?: Array<{
    shareId: string;
    shareAmountCents: number;
    sharePercentageBps?: number | null;
  }>;
  expectedVersion?: number;
}

function assertExpectedSharedVersion(currentVersion: number, expectedVersion?: number): void {
  if (expectedVersion !== undefined && currentVersion !== expectedVersion) {
    throw new ConflictError(
      'Esta transação compartilhada foi alterada por outro participante ou ação. Recarregue os dados antes de salvar novamente.',
      API_ERROR_CODES.VERSION_CONFLICT,
      {
        expectedVersion,
        currentVersion,
      },
    );
  }
}

export class UpdateSharedTransactionUseCase {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly transactionPort: TransactionPort,
    private readonly statementPort: StatementPort,
    private readonly auditLogPort: AuditLogPort,
    private readonly loader: SharedTransactionLoader,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(input: UpdateSharedFieldsInput): Promise<SharedTransactionViewDto> {
    return this.unitOfWork.runInTransaction(async () => {
      const { source, access } = await this.loader.lockAndAuthorize(input.actorUserId, input.transactionId);

      if (source.cancelledAt !== null) {
        throw new ConflictError(
          'Não é possível editar uma transação compartilhada cancelada.',
          'SHARED_TRANSACTION_CANCELLED',
        );
      }

      if (!access.canEditSharedFields) {
        if (access.actorShare.invitationStatus === 'pending_reconfirmation') {
          throw new ForbiddenError(
            'Reconfirme primeiro a alteração pendente nesta transação antes de editar campos compartilhados.',
            'RECONFIRMATION_REQUIRED',
          );
        }
        throw new ForbiddenError(
          'Apenas o proprietário ou editores podem alterar campos compartilhados.',
          'SHARED_EDIT_FORBIDDEN',
        );
      }

      assertExpectedSharedVersion(source.version, input.expectedVersion);

      const nextTotalAmountCents = input.totalAmountCents ?? source.amountCents;
      const totalChanged = nextTotalAmountCents !== source.amountCents;

      if (totalChanged) {
        if (access.role !== 'owner') {
          throw new ForbiddenError(
            'Apenas o proprietário pode alterar o valor total da transação.',
            'TOTAL_AMOUNT_OWNER_ONLY',
          );
        }
        if (source.installmentPurchaseId !== null) {
          throw new ValidationError(
            'Não é possível alterar o valor total de uma parcela individualmente.',
            'INSTALLMENT_AMOUNT_LOCKED',
          );
        }
        if (!input.shares) {
          throw new ValidationError(
            'Ao alterar o valor total, informe também as cotas atualizadas para todos os participantes.',
            'SHARES_REQUIRED_WITH_TOTAL_CHANGE',
          );
        }
      }

      const adjTotals = await this.transactionPort.getAdjustmentTotals(source.id);
      const existingRefundsCents = adjTotals.refundedCents;
      const existingReimbursementsCents = adjTotals.reimbursedCents;
      if (nextTotalAmountCents < existingRefundsCents + existingReimbursementsCents) {
        throw new ConflictError(
          'O valor total não pode ficar menor do que a soma de estornos e reembolsos já registrados.',
          'AMOUNT_BELOW_ADJUSTMENTS',
        );
      }

      const now = this.clock.now();
      const nextDescription = input.description ?? source.description;
      const nextSplitRule = input.splitRule ?? source.splitRule;
      const descriptionChanged = nextDescription !== source.description;
      const splitRuleChanged = nextSplitRule !== source.splitRule;

      const auditChanges: StoredAuditChanges = {};
      if (descriptionChanged) {
        auditChanges.description = { before: source.description, after: nextDescription };
      }
      if (totalChanged) {
        auditChanges.totalAmountCents = {
          before: source.amountCents,
          after: nextTotalAmountCents,
        };
      }
      if (splitRuleChanged) {
        auditChanges.splitRule = { before: source.splitRule, after: nextSplitRule };
      }

      const shareDiffs: StoredAuditShareDiff[] = [];

      if (input.shares !== undefined || input.splitRule !== undefined || totalChanged) {
        if (!input.shares || input.shares.length !== source.shares.length) {
          throw new ValidationError(
            'Informe os valores atualizados para todos os participantes da divisão.',
            'INCOMPLETE_SHARES_LIST',
          );
        }

        const existingById = new Map(source.shares.map((s) => [s.id, s]));
        const seenIds = new Set<string>();
        for (const sharePatch of input.shares) {
          if (!existingById.has(sharePatch.shareId) || seenIds.has(sharePatch.shareId)) {
            throw new ValidationError('Lista de participantes da divisão inválida.', 'INVALID_SHARES_LIST');
          }
          seenIds.add(sharePatch.shareId);
        }

        if (source.shares.length === 1) {
          const onlyShare = input.shares[0]!;
          if (onlyShare.shareAmountCents !== nextTotalAmountCents) {
            throw new ValidationError(
              'A cota do proprietário deve corresponder ao valor total da transação.',
              'OWNER_SHARE_TOTAL_MISMATCH',
            );
          }
        } else {
          validateSplitShares(
            nextTotalAmountCents,
            nextSplitRule,
            input.shares.map((s) => ({
              shareAmountCents: s.shareAmountCents,
              sharePercentageBps: nextSplitRule === 'percentage' ? (s.sharePercentageBps ?? null) : null,
            })),
          );
        }

        const ownerPatch = input.shares.find((s) => existingById.get(s.shareId)?.role === 'owner');
        const ownerPrev = source.shares.find((s) => s.role === 'owner');
        if (
          ownerPatch &&
          ownerPrev &&
          ownerPatch.shareAmountCents - ownerPrev.refundedShareAmountCents < existingReimbursementsCents
        ) {
          throw new ConflictError(
            'A cota líquida do proprietário não pode ficar menor do que o valor já reembolsado nesta transação.',
            'OWNER_SHARE_BELOW_REIMBURSEMENTS',
          );
        }

        const ownerEntersPendingReconfirmation =
          access.role !== 'owner' &&
          ownerPrev !== undefined &&
          ownerPrev.participantUserId !== null &&
          ownerPatch !== undefined &&
          (totalChanged || ownerPatch.shareAmountCents !== ownerPrev.shareAmountCents);

        for (const sharePatch of input.shares) {
          const prev = existingById.get(sharePatch.shareId)!;
          if (sharePatch.shareAmountCents < prev.refundedShareAmountCents) {
            throw new ConflictError(
              'A cota de um participante não pode ficar menor do que o valor já estornado nesta transação.',
              'SHARE_BELOW_REFUNDS',
            );
          }

          const nextBps =
            nextSplitRule === 'percentage' && source.shares.length >= 2
              ? (sharePatch.sharePercentageBps ?? null)
              : null;
          const shareAmountChanged = sharePatch.shareAmountCents !== prev.shareAmountCents;
          const shareBpsChanged = nextBps !== prev.sharePercentageBps;

          let nextStatus: InvitationStatus = prev.invitationStatus;
          let nextConfirmedAmount: number | null = prev.confirmedShareAmountCents;

          if (prev.id === access.actorShare.id) {
            nextStatus = 'accepted';
            nextConfirmedAmount = ownerEntersPendingReconfirmation
              ? (prev.confirmedShareAmountCents ?? prev.shareAmountCents)
              : sharePatch.shareAmountCents;
          } else if (prev.participantUserId === null && isAnonymizedPlaceholderEmail(prev.invitedEmailNormalized)) {
            nextStatus = prev.role === 'owner' ? 'accepted' : prev.invitationStatus;
            nextConfirmedAmount =
              prev.invitationStatus === 'accepted' ? sharePatch.shareAmountCents : prev.confirmedShareAmountCents;
          } else if (
            (prev.invitationStatus === 'accepted' || prev.invitationStatus === 'pending_reconfirmation') &&
            (totalChanged || shareAmountChanged)
          ) {
            nextStatus = 'pending_reconfirmation';
            nextConfirmedAmount = prev.confirmedShareAmountCents ?? prev.shareAmountCents;
          }

          await this.shareRepository.updateById(sharePatch.shareId, {
            shareAmountCents: sharePatch.shareAmountCents,
            confirmedShareAmountCents: nextConfirmedAmount,
            sharePercentageBps: nextBps,
            invitationStatus: nextStatus,
            updatedAt: now,
          });

          if (shareAmountChanged || shareBpsChanged || nextStatus !== prev.invitationStatus) {
            shareDiffs.push({
              shareId: prev.id,
              participantUserId: prev.participantUserId,
              displayName: getAuditShareDisplayName(prev),
              invitedEmail: prev.invitedEmailNormalized,
              role: prev.role,
              visibilityScope: prev.visibilityScope,
              shareAmountCentsBefore: prev.shareAmountCents,
              shareAmountCentsAfter: sharePatch.shareAmountCents,
              sharePercentageBpsBefore: prev.sharePercentageBps,
              sharePercentageBpsAfter: nextBps,
              statusBefore: prev.invitationStatus,
              statusAfter: nextStatus,
            });
          }
        }
      }

      if (shareDiffs.length > 0) {
        auditChanges.shares = shareDiffs;
      }

      await this.transactionPort.updateSharedFields(
        source.id,
        {
          description: nextDescription,
          amountCents: nextTotalAmountCents,
          splitRule: nextSplitRule,
        },
        now,
        input.expectedVersion,
      );

      if (totalChanged && source.statementId && source.ownerUserId) {
        await this.statementPort.reconcileStatuses([source.statementId], source.ownerUserId);
      }

      if (Object.keys(auditChanges).length > 0) {
        await this.auditLogPort.record({
          entityType: 'transaction',
          entityId: source.id,
          transactionId: source.id,
          actorUserId: input.actorUserId,
          action: 'shared_updated',
          changes: auditChanges,
        });
      }

      return this.loader.loadAndProjectForActor(input.actorUserId, source.id);
    });
  }
}

export class ReconfirmSharedTransactionUseCase {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly transactionPort: TransactionPort,
    private readonly userDirectoryPort: UserDirectoryPort,
    private readonly auditLogPort: AuditLogPort,
    private readonly loader: SharedTransactionLoader,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(
    actorUserId: string,
    transactionId: string,
    expectedVersion?: number,
  ): Promise<SharedTransactionViewDto> {
    return this.unitOfWork.runInTransaction(async () => {
      const lockedTx = await this.transactionPort.lockByIdForUpdate(transactionId);
      if (!lockedTx) {
        throw new NotFoundError('Transação compartilhada não encontrada.', 'SHARED_TRANSACTION_NOT_FOUND');
      }

      const share = await this.shareRepository.findByTransactionIdAndParticipantForUpdate(transactionId, actorUserId);
      if (!share) {
        throw new NotFoundError('Transação compartilhada não encontrada.', 'SHARED_TRANSACTION_NOT_FOUND');
      }

      if (lockedTx.cancelledAt !== null) {
        throw new ConflictError(
          'Não é possível reconfirmar uma transação compartilhada que foi cancelada.',
          'SHARED_TRANSACTION_CANCELLED',
        );
      }

      if (!share.isPendingReconfirmation()) {
        throw new ConflictError(
          'Esta participação não possui alteração pendente de reconfirmação.',
          'RECONFIRMATION_NOT_PENDING',
        );
      }

      assertExpectedSharedVersion(lockedTx.version, expectedVersion);

      const actorUser = await this.userDirectoryPort.findById(actorUserId);
      const previousConfirmedCents =
        share.confirmedShareAmountCents !== null ? share.confirmedShareAmountCents : share.shareAmountCents;
      const nextConfirmedCents = share.shareAmountCents;
      const now = this.clock.now();

      await this.shareRepository.updateById(share.id, {
        invitationStatus: 'accepted',
        confirmedShareAmountCents: nextConfirmedCents,
        respondedAt: now,
        updatedAt: now,
      });

      if (share.role === 'owner') {
        await this.shareRepository.commitAcceptedGuestConfirmedAmounts(transactionId, now);
      }

      await this.transactionPort.bumpVersion(transactionId, now);

      await this.auditLogPort.record({
        entityType: 'transaction',
        entityId: transactionId,
        transactionId,
        actorUserId,
        action: 'share_reconfirmed',
        changes: {
          shares: [
            {
              shareId: share.id,
              participantUserId: actorUserId,
              displayName: actorUser?.name ?? share.invitedEmailNormalized,
              invitedEmail: share.invitedEmailNormalized,
              role: share.role,
              visibilityScope: share.visibilityScope,
              shareAmountCentsBefore: previousConfirmedCents,
              shareAmountCentsAfter: nextConfirmedCents,
              statusBefore: 'pending_reconfirmation',
              statusAfter: 'accepted',
            },
          ],
        },
      });

      return this.loader.loadAndProjectForActor(actorUserId, transactionId);
    });
  }
}

export interface RemoveParticipantInput {
  actorUserId: string;
  transactionId: string;
  targetShareId: string;
  splitRule?: SplitRule;
  shares?: Array<{
    shareId: string;
    shareAmountCents: number;
    sharePercentageBps?: number | null;
  }>;
  expectedVersion?: number;
}

export class RemoveSharedParticipantUseCase {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly removalGuardRegistry: ParticipantRemovalGuardRegistry,
    private readonly transactionPort: TransactionPort,
    private readonly auditLogPort: AuditLogPort,
    private readonly loader: SharedTransactionLoader,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(input: RemoveParticipantInput): Promise<SharedTransactionViewDto> {
    return this.unitOfWork.runInTransaction(async () => {
      const { source, access } = await this.loader.lockAndAuthorize(input.actorUserId, input.transactionId);

      if (!access.canManageParticipants) {
        throw new ForbiddenError(
          'Apenas o proprietário pode remover participantes da transação compartilhada.',
          'PARTICIPANT_MANAGEMENT_OWNER_ONLY',
        );
      }

      if (source.cancelledAt !== null) {
        throw new ConflictError(
          'Não é possível remover participantes de uma transação compartilhada cancelada.',
          'SHARED_TRANSACTION_CANCELLED',
        );
      }

      assertExpectedSharedVersion(source.version, input.expectedVersion);

      const targetShare = source.shares.find((s) => s.id === input.targetShareId);
      if (!targetShare) {
        throw new NotFoundError('Participante não encontrado nesta transação.', 'SHARED_PARTICIPANT_NOT_FOUND');
      }

      if (targetShare.role === 'owner') {
        throw new ValidationError(
          'O proprietário não pode ser removido da própria transação compartilhada.',
          'CANNOT_REMOVE_OWNER',
        );
      }

      if (targetShare.refundedShareAmountCents > 0) {
        throw new ConflictError(
          'Não é possível remover este participante porque já há um estorno proporcional aplicado à cota dele.',
          'PARTICIPANT_HAS_PROPORTIONAL_REFUND',
        );
      }

      const isAnonymizedTarget =
        targetShare.participantUserId === null && isAnonymizedPlaceholderEmail(targetShare.invitedEmailNormalized);

      if (targetShare.participantUserId !== null || isAnonymizedTarget) {
        const hasLinkedSettlement = await this.removalGuardRegistry.hasLinkedSettlement(
          source.id,
          targetShare.participantUserId,
        );
        if (hasLinkedSettlement) {
          throw new ConflictError(
            'Não é possível remover este participante porque já existe um acerto de contas vinculado a esta transação. Realize um ajuste ou cancele a transação explicitamente.',
            'PARTICIPANT_HAS_LINKED_SETTLEMENT',
          );
        }
      }

      const remainingShares = source.shares.filter((s) => s.id !== targetShare.id);
      const nextSplitRule = input.splitRule ?? source.splitRule;

      let recalculated: Array<{
        shareId: string;
        shareAmountCents: number;
        sharePercentageBps: number | null;
      }>;

      if (input.shares) {
        if (input.shares.length !== remainingShares.length) {
          throw new ValidationError(
            'Informe as cotas recalculadas para todos os participantes restantes.',
            'INCOMPLETE_REMAINING_SHARES',
          );
        }
        const remainingIds = new Set(remainingShares.map((s) => s.id));
        const seenIds = new Set<string>();
        for (const patch of input.shares) {
          if (!remainingIds.has(patch.shareId) || seenIds.has(patch.shareId)) {
            throw new ValidationError('Lista de participantes restantes inválida.', 'INVALID_REMAINING_SHARES');
          }
          seenIds.add(patch.shareId);
        }
        if (remainingShares.length === 1) {
          if (input.shares[0]!.shareAmountCents !== source.amountCents) {
            throw new ValidationError(
              'A cota do proprietário restante deve ser igual ao valor total da transação.',
              'OWNER_SHARE_TOTAL_MISMATCH',
            );
          }
          recalculated = [
            {
              shareId: input.shares[0]!.shareId,
              shareAmountCents: source.amountCents,
              sharePercentageBps: null,
            },
          ];
        } else {
          validateSplitShares(
            source.amountCents,
            nextSplitRule,
            input.shares.map((s) => ({
              shareAmountCents: s.shareAmountCents,
              sharePercentageBps: nextSplitRule === 'percentage' ? (s.sharePercentageBps ?? null) : null,
            })),
          );
          recalculated = input.shares.map((s) => ({
            shareId: s.shareId,
            shareAmountCents: s.shareAmountCents,
            sharePercentageBps: nextSplitRule === 'percentage' ? (s.sharePercentageBps ?? null) : null,
          }));
        }
      } else {
        recalculated = computeAutomaticRemainingSplit(source.amountCents, nextSplitRule, targetShare, remainingShares);
      }

      const now = this.clock.now();
      const remainingById = new Map(remainingShares.map((s) => [s.id, s]));
      const adjTotals = await this.transactionPort.getAdjustmentTotals(source.id);
      const existingReimbursementsForRemoval = adjTotals.reimbursedCents;

      for (const nextShare of recalculated) {
        const prev = remainingById.get(nextShare.shareId)!;
        if (nextShare.shareAmountCents < prev.refundedShareAmountCents) {
          throw new ConflictError(
            'O recálculo da divisão reduziria uma cota abaixo do valor já estornado. Informe uma divisão compatível ou cancele a transação.',
            'SHARE_BELOW_REFUNDS',
          );
        }
        if (
          prev.role === 'owner' &&
          nextShare.shareAmountCents - prev.refundedShareAmountCents < existingReimbursementsForRemoval
        ) {
          throw new ConflictError(
            'A cota líquida do proprietário não pode ficar abaixo do valor já reembolsado.',
            'OWNER_SHARE_BELOW_REIMBURSEMENTS',
          );
        }
      }

      const shareDiffs: StoredAuditShareDiff[] = [
        {
          shareId: targetShare.id,
          participantUserId: targetShare.participantUserId,
          displayName: getAuditShareDisplayName(targetShare),
          invitedEmail: targetShare.invitedEmailNormalized,
          role: targetShare.role,
          visibilityScope: targetShare.visibilityScope,
          shareAmountCentsBefore: targetShare.shareAmountCents,
          shareAmountCentsAfter: null,
          sharePercentageBpsBefore: targetShare.sharePercentageBps,
          sharePercentageBpsAfter: null,
          statusBefore: targetShare.invitationStatus,
          statusAfter: 'removed',
        },
      ];

      for (const nextShare of recalculated) {
        const prev = remainingById.get(nextShare.shareId)!;
        const shareAmountChanged = nextShare.shareAmountCents !== prev.shareAmountCents;

        let nextStatus: InvitationStatus = prev.invitationStatus;
        let nextConfirmedAmount: number | null = prev.confirmedShareAmountCents;

        if (prev.id === access.actorShare.id) {
          nextStatus = 'accepted';
          nextConfirmedAmount = nextShare.shareAmountCents;
        } else if (
          (prev.invitationStatus === 'accepted' || prev.invitationStatus === 'pending_reconfirmation') &&
          shareAmountChanged
        ) {
          nextStatus = 'pending_reconfirmation';
          nextConfirmedAmount = prev.confirmedShareAmountCents ?? prev.shareAmountCents;
        }

        await this.shareRepository.updateById(nextShare.shareId, {
          shareAmountCents: nextShare.shareAmountCents,
          confirmedShareAmountCents: nextConfirmedAmount,
          sharePercentageBps: nextShare.sharePercentageBps,
          invitationStatus: nextStatus,
          updatedAt: now,
        });

        if (
          shareAmountChanged ||
          nextShare.sharePercentageBps !== prev.sharePercentageBps ||
          nextStatus !== prev.invitationStatus
        ) {
          shareDiffs.push({
            shareId: prev.id,
            participantUserId: prev.participantUserId,
            displayName: getAuditShareDisplayName(prev),
            invitedEmail: prev.invitedEmailNormalized,
            role: prev.role,
            visibilityScope: prev.visibilityScope,
            shareAmountCentsBefore: prev.shareAmountCents,
            shareAmountCentsAfter: nextShare.shareAmountCents,
            sharePercentageBpsBefore: prev.sharePercentageBps,
            sharePercentageBpsAfter: nextShare.sharePercentageBps,
            statusBefore: prev.invitationStatus,
            statusAfter: nextStatus,
          });
        }
      }

      await this.shareRepository.deleteByIdAndTransaction(targetShare.id, source.id);

      await this.transactionPort.updateSharedFields(
        source.id,
        { splitRule: nextSplitRule },
        now,
        input.expectedVersion,
      );

      const auditChanges: StoredAuditChanges = {
        removedParticipant: {
          shareId: targetShare.id,
          participantUserId: targetShare.participantUserId,
          displayName: getAuditShareDisplayName(targetShare),
          shareAmountCentsBefore: targetShare.shareAmountCents,
        },
        shares: shareDiffs,
      };
      if (nextSplitRule !== source.splitRule) {
        auditChanges.splitRule = { before: source.splitRule, after: nextSplitRule };
      }

      await this.auditLogPort.record({
        entityType: 'transaction',
        entityId: source.id,
        transactionId: source.id,
        actorUserId: input.actorUserId,
        action: 'participant_removed',
        changes: auditChanges,
      });

      return this.loader.loadAndProjectForActor(input.actorUserId, source.id);
    });
  }
}

export class CancelSharedTransactionUseCase {
  constructor(
    private readonly transactionPort: TransactionPort,
    private readonly auditLogPort: AuditLogPort,
    private readonly loader: SharedTransactionLoader,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(
    actorUserId: string,
    transactionId: string,
    reason?: string | null,
    expectedVersion?: number,
  ): Promise<SharedTransactionViewDto> {
    return this.unitOfWork.runInTransaction(async () => {
      const { source, access } = await this.loader.lockAndAuthorize(actorUserId, transactionId);

      if (!access.canManageParticipants) {
        throw new ForbiddenError(
          'Apenas o proprietário pode cancelar a transação compartilhada.',
          'CANCEL_SHARED_OWNER_ONLY',
        );
      }

      if (source.cancelledAt !== null) {
        throw new ConflictError(
          'Esta transação compartilhada já foi cancelada.',
          'SHARED_TRANSACTION_ALREADY_CANCELLED',
        );
      }

      assertExpectedSharedVersion(source.version, expectedVersion);

      const normalizedReason = reason?.trim() ? reason.trim() : null;
      const now = this.clock.now();

      await this.transactionPort.cancelSharedTransaction(
        source.id,
        actorUserId,
        normalizedReason,
        source.ownerUserId,
        source.statementId,
        now,
        expectedVersion,
      );

      await this.auditLogPort.record({
        entityType: 'transaction',
        entityId: source.id,
        transactionId: source.id,
        actorUserId,
        action: 'shared_cancelled',
        changes: {
          cancelled: {
            before: false,
            after: true,
            reason: normalizedReason,
          },
        },
      });

      return this.loader.loadAndProjectForActor(actorUserId, source.id);
    });
  }
}

export interface UpdateMyShareMetadataInput {
  actorUserId: string;
  transactionId: string;
  categoryId?: string | null;
  privateNotes?: string | null;
}

export class UpdateMyShareMetadataUseCase {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly categoryPort: CategoryPort,
    private readonly transactionPort: TransactionPort,
    private readonly auditLogPort: AuditLogPort,
    private readonly loader: SharedTransactionLoader,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(input: UpdateMyShareMetadataInput): Promise<SharedTransactionViewDto> {
    return this.unitOfWork.runInTransaction(async () => {
      const sources = await this.loader.loadSourcesForActor(input.actorUserId, [input.transactionId]);
      const source = sources.get(input.transactionId);
      if (!source) {
        throw new NotFoundError('Transação compartilhada não encontrada.', 'SHARED_TRANSACTION_NOT_FOUND');
      }

      const access = authorizeSharedTransactionAccess(input.actorUserId, source.shares);
      if (!access) {
        throw new NotFoundError('Transação compartilhada não encontrada.', 'SHARED_TRANSACTION_NOT_FOUND');
      }

      if (source.cancelledAt !== null) {
        throw new ConflictError(
          'Não é possível editar metadados de uma transação compartilhada cancelada.',
          'SHARED_TRANSACTION_CANCELLED',
        );
      }

      const nextCategoryId = input.categoryId !== undefined ? input.categoryId : access.actorShare.categoryId;
      const nextPrivateNotes =
        input.privateNotes !== undefined ? input.privateNotes?.trim() || null : access.actorShare.privateNotes;

      if (nextCategoryId !== null) {
        await this.categoryPort.assertOwned(nextCategoryId, input.actorUserId);
      }

      const now = this.clock.now();
      await this.shareRepository.updateById(access.actorShare.id, {
        categoryId: nextCategoryId,
        privateNotes: nextPrivateNotes,
        updatedAt: now,
      });

      if (access.role === 'owner') {
        const ownerPrivateChanges: NonNullable<StoredAuditChanges['ownerPrivate']> = {};
        if (nextCategoryId !== source.categoryId) {
          ownerPrivateChanges.categoryId = { before: source.categoryId, after: nextCategoryId };
        }
        if (nextPrivateNotes !== source.privateNotes) {
          ownerPrivateChanges.privateNotesChanged = true;
        }

        await this.transactionPort.updateOwnerPrivateMetadata(
          source.id,
          {
            categoryId: nextCategoryId,
            privateNotes: nextPrivateNotes,
          },
          now,
        );

        if (Object.keys(ownerPrivateChanges).length > 0) {
          await this.auditLogPort.record({
            entityType: 'transaction',
            entityId: source.id,
            transactionId: source.id,
            actorUserId: input.actorUserId,
            action: 'shared_updated',
            changes: { ownerPrivate: ownerPrivateChanges },
          });
        }
      }

      return this.loader.loadAndProjectForActor(input.actorUserId, source.id);
    });
  }
}
