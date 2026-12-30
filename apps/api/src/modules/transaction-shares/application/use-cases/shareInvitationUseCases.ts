import type {
  AcceptShareInvitationResponse,
  DeclineShareInvitationResponse,
  InvitableParticipantRole,
  InvitationStatus,
  RespondShareInvitationResponse,
  ShareInvitationDto,
  SharedTransactionViewDto,
  SplitRule,
  VisibilityScope,
} from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { ConflictError, NotFoundError, ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { Email } from '../../../../shared/domain/value-objects/email.js';
import type { AuditLogPort, StoredAuditShareDiff } from '../../../audit/index.js';
import type { UserDirectoryPort } from '../../../auth/index.js';
import type { TransactionPort } from '../../../transactions/index.js';
import { TransactionShare } from '../../domain/entities/transactionShare.js';
import type { TransactionShareRepository } from '../../domain/repositories/transactionShareRepository.js';
import { projectShareInvitation } from '../../domain/services/fieldProjector.js';
import { validateSplitShares } from '../../domain/services/splitPolicy.js';
import type { SharedTransactionLoader } from '../services/sharedTransactionLoader.js';

export interface ShareTransactionInput {
  actorUserId: string;
  transactionId: string;
  splitRule: SplitRule;
  ownerShareAmountCents: number;
  ownerSharePercentageBps?: number | null;
  participants: Array<{
    email: string;
    role: InvitableParticipantRole;
    visibilityScope?: VisibilityScope;
    shareAmountCents: number;
    sharePercentageBps?: number | null;
  }>;
}

export class ShareTransactionUseCase {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly transactionPort: TransactionPort,
    private readonly userDirectoryPort: UserDirectoryPort,
    private readonly auditLogPort: AuditLogPort,
    private readonly loader: SharedTransactionLoader,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(input: ShareTransactionInput): Promise<SharedTransactionViewDto> {
    return this.unitOfWork.runInTransaction(async () => {
      const txRow = await this.transactionPort.findByIdAndOwnerForUpdate(input.transactionId, input.actorUserId);
      if (!txRow) {
        throw new NotFoundError('Transação não encontrada.', 'TRANSACTION_NOT_FOUND');
      }

      if (txRow.cancelledAt !== null) {
        throw new ConflictError('Esta transação já foi cancelada.', 'SHARED_TRANSACTION_CANCELLED');
      }

      if (txRow.type !== 'income' && txRow.type !== 'expense') {
        throw new ValidationError(
          'Apenas receitas e despesas podem ser compartilhadas.',
          'UNSHAREABLE_TRANSACTION_TYPE',
        );
      }

      if (txRow.splitRule !== null) {
        throw new ConflictError(
          'Esta transação já está compartilhada. Utilize a edição de transação compartilhada.',
          'TRANSACTION_ALREADY_SHARED',
        );
      }

      const adjTotals = await this.transactionPort.getAdjustmentTotals(txRow.id);
      if (adjTotals.refundedCents > 0 || adjTotals.reimbursedCents > 0) {
        throw new ConflictError(
          'Esta despesa já possui estornos ou reembolsos registrados e não pode ser compartilhada posteriormente.',
          'TRANSACTION_HAS_ADJUSTMENTS',
        );
      }

      const ownerUser = await this.userDirectoryPort.findById(input.actorUserId);
      if (!ownerUser) {
        throw new NotFoundError('Usuário proprietário não encontrado.', 'OWNER_NOT_FOUND');
      }

      const seenEmails = new Set<string>([ownerUser.emailNormalized]);
      const normalizedParticipants = input.participants.map((participant) => {
        const emailNormalized = Email.create(participant.email).toString();
        if (emailNormalized === ownerUser.emailNormalized) {
          throw new ValidationError('Não é possível convidar o próprio e-mail do proprietário.', 'CANNOT_INVITE_SELF');
        }
        if (seenEmails.has(emailNormalized)) {
          throw new ValidationError(
            'Não repita o mesmo e-mail na lista de participantes.',
            'DUPLICATE_PARTICIPANT_EMAIL',
          );
        }
        seenEmails.add(emailNormalized);

        if (participant.role === 'editor' && participant.visibilityScope === 'restricted') {
          throw new ValidationError(
            'Editores possuem acesso completo aos campos compartilhados; o modo restrito é exclusivo para Visualizadores.',
            'INVALID_VISIBILITY_SCOPE_FOR_ROLE',
          );
        }

        const visibilityScope: VisibilityScope =
          participant.role === 'editor' ? 'full' : (participant.visibilityScope ?? 'full');

        return {
          emailNormalized,
          role: participant.role,
          visibilityScope,
          shareAmountCents: participant.shareAmountCents,
          sharePercentageBps: input.splitRule === 'percentage' ? (participant.sharePercentageBps ?? null) : null,
        };
      });

      const ownerSharePercentageBps = input.splitRule === 'percentage' ? (input.ownerSharePercentageBps ?? null) : null;

      validateSplitShares(txRow.amountCents, input.splitRule, [
        {
          shareAmountCents: input.ownerShareAmountCents,
          sharePercentageBps: ownerSharePercentageBps,
        },
        ...normalizedParticipants.map((p) => ({
          shareAmountCents: p.shareAmountCents,
          sharePercentageBps: p.sharePercentageBps,
        })),
      ]);

      // Silently bind existing accounts by e-mail without exposing existence in the response (T-06 / Scenario 2).
      const invitedEmails = normalizedParticipants.map((p) => p.emailNormalized);
      const usersByEmail = await this.userDirectoryPort.findByNormalizedEmails(invitedEmails);

      const now = this.clock.now();
      await this.transactionPort.markAsShared(txRow.id, input.splitRule, now);

      const sharesToInsert: TransactionShare[] = [
        TransactionShare.create({
          transactionId: txRow.id,
          ownerUserId: input.actorUserId,
          participantUserId: input.actorUserId,
          invitedEmailNormalized: ownerUser.emailNormalized,
          role: 'owner',
          visibilityScope: 'full',
          invitationStatus: 'accepted',
          shareAmountCents: input.ownerShareAmountCents,
          confirmedShareAmountCents: input.ownerShareAmountCents,
          sharePercentageBps: ownerSharePercentageBps,
          currencyCode: txRow.currencyCode,
          categoryId: txRow.categoryId,
          privateNotes: txRow.privateNotes,
          respondedAt: now,
          now,
        }),
        ...normalizedParticipants.map((p) =>
          TransactionShare.create({
            transactionId: txRow.id,
            ownerUserId: input.actorUserId,
            participantUserId: usersByEmail.get(p.emailNormalized)?.id ?? null,
            invitedEmailNormalized: p.emailNormalized,
            role: p.role,
            visibilityScope: p.visibilityScope,
            invitationStatus: 'pending',
            shareAmountCents: p.shareAmountCents,
            confirmedShareAmountCents: null,
            sharePercentageBps: p.sharePercentageBps,
            currencyCode: txRow.currencyCode,
            categoryId: null,
            privateNotes: null,
            respondedAt: null,
            now,
          }),
        ),
      ];

      const insertedShares = await this.shareRepository.createMany(sharesToInsert);

      const auditShares: StoredAuditShareDiff[] = insertedShares.map((s) => ({
        shareId: s.id,
        participantUserId: s.participantUserId,
        displayName: s.role === 'owner' ? ownerUser.name : s.invitedEmailNormalized,
        invitedEmail: s.invitedEmailNormalized,
        role: s.role,
        visibilityScope: s.visibilityScope,
        shareAmountCentsBefore: null,
        shareAmountCentsAfter: s.shareAmountCents,
        sharePercentageBpsBefore: null,
        sharePercentageBpsAfter: s.sharePercentageBps,
        statusBefore: null,
        statusAfter: s.invitationStatus,
      }));

      await this.auditLogPort.record({
        entityType: 'transaction',
        entityId: txRow.id,
        transactionId: txRow.id,
        actorUserId: input.actorUserId,
        action: 'transaction_shared',
        changes: {
          totalAmountCents: { before: txRow.amountCents, after: txRow.amountCents },
          splitRule: { before: input.splitRule, after: input.splitRule },
          shares: auditShares,
        },
      });

      return this.loader.loadAndProjectForActor(input.actorUserId, txRow.id);
    });
  }
}

export class ListPendingShareInvitationsUseCase {
  constructor(
    private readonly shareRepository: TransactionShareRepository,
    private readonly loader: SharedTransactionLoader,
  ) {}

  public async execute(actorUserId: string): Promise<ShareInvitationDto[]> {
    const pendingShares = await this.shareRepository.findPendingByParticipant(actorUserId);
    if (pendingShares.length === 0) {
      return [];
    }

    const sources = await this.loader.loadSourcesForActor(
      actorUserId,
      pendingShares.map((s) => s.transactionId),
    );

    const invitations: ShareInvitationDto[] = [];
    for (const pending of pendingShares) {
      const source = sources.get(pending.transactionId);
      if (!source || source.cancelledAt !== null) continue;
      const share = source.shares.find((s) => s.id === pending.id);
      if (!share) continue;
      invitations.push(projectShareInvitation(share, source));
    }

    return invitations;
  }
}

export type RespondToShareInvitationResult = RespondShareInvitationResponse;

export class RespondToShareInvitationUseCase {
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
    shareId: string,
    decision: 'accept',
  ): Promise<AcceptShareInvitationResponse>;
  public async execute(
    actorUserId: string,
    shareId: string,
    decision: 'decline',
  ): Promise<DeclineShareInvitationResponse>;
  public async execute(
    actorUserId: string,
    shareId: string,
    decision: 'accept' | 'decline',
  ): Promise<RespondToShareInvitationResult>;
  public async execute(
    actorUserId: string,
    shareId: string,
    decision: 'accept' | 'decline',
  ): Promise<RespondToShareInvitationResult> {
    return this.unitOfWork.runInTransaction(async () => {
      const shareRef = await this.shareRepository.findById(shareId);
      if (!shareRef || shareRef.participantUserId !== actorUserId || shareRef.role === 'owner') {
        throw new NotFoundError('Convite de compartilhamento não encontrado.', 'SHARE_INVITATION_NOT_FOUND');
      }

      const lockedTx = await this.transactionPort.lockByIdForUpdate(shareRef.transactionId);
      if (!lockedTx) {
        throw new NotFoundError('Convite de compartilhamento não encontrado.', 'SHARE_INVITATION_NOT_FOUND');
      }

      const share = await this.shareRepository.findByIdAndParticipantNonOwnerForUpdate(shareId, actorUserId);
      if (!share) {
        throw new NotFoundError('Convite de compartilhamento não encontrado.', 'SHARE_INVITATION_NOT_FOUND');
      }

      if (lockedTx.cancelledAt !== null) {
        throw new ConflictError(
          'Esta transação compartilhada foi cancelada pelo proprietário.',
          'SHARED_TRANSACTION_CANCELLED',
        );
      }

      if (!share.isPendingInvitation()) {
        throw new ConflictError('Este convite já foi respondido anteriormente.', 'SHARE_INVITATION_ALREADY_RESPONDED');
      }

      const actorUser = await this.userDirectoryPort.findById(actorUserId);
      const nextStatus: InvitationStatus = decision === 'accept' ? 'accepted' : 'declined';
      const nextConfirmedAmount = decision === 'accept' ? share.shareAmountCents : null;
      const now = this.clock.now();

      await this.shareRepository.updateById(share.id, {
        invitationStatus: nextStatus,
        confirmedShareAmountCents: nextConfirmedAmount,
        respondedAt: now,
        updatedAt: now,
      });

      await this.transactionPort.bumpVersion(share.transactionId, now);

      await this.auditLogPort.record({
        entityType: 'transaction',
        entityId: share.transactionId,
        transactionId: share.transactionId,
        actorUserId,
        action: decision === 'accept' ? 'share_accepted' : 'share_declined',
        changes: {
          shares: [
            {
              shareId: share.id,
              participantUserId: actorUserId,
              displayName:
                decision === 'accept'
                  ? (actorUser?.name ?? share.invitedEmailNormalized)
                  : share.invitedEmailNormalized,
              invitedEmail: share.invitedEmailNormalized,
              role: share.role,
              visibilityScope: share.visibilityScope,
              shareAmountCentsBefore: share.shareAmountCents,
              shareAmountCentsAfter: share.shareAmountCents,
              statusBefore: 'pending',
              statusAfter: nextStatus,
            },
          ],
        },
      });

      if (decision === 'decline') {
        return { status: 'declined', shareId: share.id };
      }

      const transaction = await this.loader.loadAndProjectForActor(actorUserId, share.transactionId);
      return { status: 'accepted', transaction };
    });
  }
}
