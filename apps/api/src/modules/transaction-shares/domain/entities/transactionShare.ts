import {
  DEFAULT_CURRENCY_CODE,
  isAnonymizedPlaceholderEmail,
  safeSubtractCents,
  type InvitationStatus,
  type ParticipantRole,
  type VisibilityScope,
} from '@bianchi-finance/shared';
import { AggregateRoot } from '../../../../shared/domain/entities/aggregateRoot.js';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { Email } from '../../../../shared/domain/value-objects/email.js';
import { MoneyCents, validateDomainCurrencyCode } from '../../../../shared/domain/value-objects/moneyCents.js';
import { PercentageBps } from '../value-objects/percentageBps.js';

export interface TransactionShareProps {
  id: string;
  transactionId: string;
  ownerUserId: string | null;
  participantUserId: string | null;
  invitedEmailNormalized: string;
  role: ParticipantRole;
  visibilityScope: VisibilityScope;
  invitationStatus: InvitationStatus;
  shareAmountCents: number;
  confirmedShareAmountCents: number | null;
  refundedShareAmountCents: number;
  sharePercentageBps: number | null;
  currencyCode: string;
  categoryId: string | null;
  privateNotes: string | null;
  respondedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export class TransactionShare extends AggregateRoot {
  public readonly id: string;
  public readonly transactionId: string;
  public readonly ownerUserId: string | null;
  public readonly participantUserId: string | null;
  public readonly invitedEmailNormalized: string;
  public readonly role: ParticipantRole;
  public readonly visibilityScope: VisibilityScope;
  public readonly invitationStatus: InvitationStatus;
  public readonly shareAmountCents: number;
  public readonly confirmedShareAmountCents: number | null;
  public readonly refundedShareAmountCents: number;
  public readonly sharePercentageBps: number | null;
  public readonly currencyCode: string;
  public readonly categoryId: string | null;
  public readonly privateNotes: string | null;
  public readonly respondedAt: Date | null;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  private constructor(props: TransactionShareProps) {
    super();
    this.id = props.id;
    this.transactionId = props.transactionId;
    this.ownerUserId = props.ownerUserId;
    this.participantUserId = props.participantUserId;
    this.invitedEmailNormalized = props.invitedEmailNormalized;
    this.role = props.role;
    this.visibilityScope = props.visibilityScope;
    this.invitationStatus = props.invitationStatus;
    this.shareAmountCents = props.shareAmountCents;
    this.confirmedShareAmountCents = props.confirmedShareAmountCents;
    this.refundedShareAmountCents = props.refundedShareAmountCents;
    this.sharePercentageBps = props.sharePercentageBps;
    this.currencyCode = props.currencyCode;
    this.categoryId = props.categoryId;
    this.privateNotes = props.privateNotes;
    this.respondedAt = props.respondedAt;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  public static create(input: {
    transactionId: string;
    ownerUserId: string;
    participantUserId: string | null;
    invitedEmailNormalized: string;
    role: ParticipantRole;
    visibilityScope: VisibilityScope;
    invitationStatus: InvitationStatus;
    shareAmountCents: number;
    confirmedShareAmountCents: number | null;
    sharePercentageBps: number | null;
    currencyCode?: string;
    categoryId: string | null;
    privateNotes: string | null;
    respondedAt: Date | null;
    now: Date;
  }): TransactionShare {
    const email = Email.create(input.invitedEmailNormalized);
    const amount = MoneyCents.positive(input.shareAmountCents, 'O valor da cota');
    const currencyCode = validateDomainCurrencyCode(input.currencyCode ?? DEFAULT_CURRENCY_CODE);
    const percentageBps =
      input.sharePercentageBps !== null ? PercentageBps.create(input.sharePercentageBps).toNumber() : null;

    if (input.role !== 'viewer' && input.visibilityScope !== 'full') {
      throw new ValidationError(
        'Editores possuem acesso completo aos campos compartilhados; o modo restrito é exclusivo para Visualizadores.',
        'INVALID_VISIBILITY_SCOPE_FOR_ROLE',
      );
    }

    return new TransactionShare({
      id: '',
      transactionId: input.transactionId,
      ownerUserId: input.ownerUserId,
      participantUserId: input.participantUserId,
      invitedEmailNormalized: email.toString(),
      role: input.role,
      visibilityScope: input.visibilityScope,
      invitationStatus: input.invitationStatus,
      shareAmountCents: amount.toNumber(),
      confirmedShareAmountCents: input.confirmedShareAmountCents,
      refundedShareAmountCents: 0,
      sharePercentageBps: percentageBps,
      currencyCode,
      categoryId: input.categoryId,
      privateNotes: input.privateNotes,
      respondedAt: input.respondedAt,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  public static reconstitute(props: TransactionShareProps): TransactionShare {
    return new TransactionShare(props);
  }

  public isAnonymized(): boolean {
    return this.participantUserId === null && isAnonymizedPlaceholderEmail(this.invitedEmailNormalized);
  }

  public isActiveParticipant(): boolean {
    return this.invitationStatus === 'accepted' || this.invitationStatus === 'pending_reconfirmation';
  }

  public isPendingInvitation(): boolean {
    return this.invitationStatus === 'pending';
  }

  public isPendingReconfirmation(): boolean {
    return this.invitationStatus === 'pending_reconfirmation';
  }

  public netShareAmountCents(): number {
    return Math.max(0, safeSubtractCents(this.shareAmountCents, this.refundedShareAmountCents));
  }

  public netConfirmedShareAmountCents(): number {
    if (this.confirmedShareAmountCents === null) return 0;
    return Math.max(0, safeSubtractCents(this.confirmedShareAmountCents, this.refundedShareAmountCents));
  }
}
