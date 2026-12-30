import { DEFAULT_CURRENCY_CODE } from '@bianchi-finance/shared';
import { AggregateRoot } from '../../../../shared/domain/entities/aggregateRoot.js';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { IsoDate } from '../../../../shared/domain/value-objects/isoDate.js';
import { MoneyCents, validateDomainCurrencyCode } from '../../../../shared/domain/value-objects/moneyCents.js';

export interface SettlementProps {
  id: string;
  payerUserId: string | null;
  receiverUserId: string | null;
  transactionId: string | null;
  amountCents: number;
  currencyCode: string;
  payerFinancialAccountId: string | null;
  receiverFinancialAccountId: string | null;
  settledOn: string;
  notes: string | null;
  createdByUserId: string | null;
  createdAt: Date;
}

export class Settlement extends AggregateRoot {
  public readonly id: string;
  public readonly payerUserId: string | null;
  public readonly receiverUserId: string | null;
  public readonly transactionId: string | null;
  public readonly amountCents: number;
  public readonly currencyCode: string;
  public readonly payerFinancialAccountId: string | null;
  public readonly receiverFinancialAccountId: string | null;
  public readonly settledOn: string;
  public readonly notes: string | null;
  public readonly createdByUserId: string | null;
  public readonly createdAt: Date;

  private constructor(props: SettlementProps) {
    super();
    this.id = props.id;
    this.payerUserId = props.payerUserId;
    this.receiverUserId = props.receiverUserId;
    this.transactionId = props.transactionId;
    this.amountCents = props.amountCents;
    this.currencyCode = props.currencyCode;
    this.payerFinancialAccountId = props.payerFinancialAccountId;
    this.receiverFinancialAccountId = props.receiverFinancialAccountId;
    this.settledOn = props.settledOn;
    this.notes = props.notes;
    this.createdByUserId = props.createdByUserId;
    this.createdAt = props.createdAt;
  }

  public static create(input: {
    payerUserId: string;
    receiverUserId: string;
    transactionId: string | null;
    amountCents: number;
    currencyCode?: string;
    payerFinancialAccountId: string | null;
    receiverFinancialAccountId: string | null;
    settledOn: string;
    notes: string | null;
    createdByUserId: string;
    now: Date;
  }): Settlement {
    if (input.payerUserId === input.receiverUserId) {
      throw new ValidationError('Não é possível registrar um acerto consigo mesmo.', 'SETTLEMENT_SAME_PARTY');
    }

    const amount = MoneyCents.positive(input.amountCents, 'O valor do acerto');
    const currencyCode = validateDomainCurrencyCode(input.currencyCode ?? DEFAULT_CURRENCY_CODE);
    const settledOn = IsoDate.parse(input.settledOn);
    const normalizedNotes = input.notes?.trim() ? input.notes.trim() : null;
    if (normalizedNotes && normalizedNotes.length > 500) {
      throw new ValidationError('As observações podem ter no máximo 500 caracteres.', 'INVALID_SETTLEMENT_NOTES');
    }

    return new Settlement({
      id: '',
      payerUserId: input.payerUserId,
      receiverUserId: input.receiverUserId,
      transactionId: input.transactionId,
      amountCents: amount.toNumber(),
      currencyCode,
      payerFinancialAccountId: input.payerFinancialAccountId,
      receiverFinancialAccountId: input.receiverFinancialAccountId,
      settledOn: settledOn.toString(),
      notes: normalizedNotes,
      createdByUserId: input.createdByUserId,
      createdAt: input.now,
    });
  }

  public static reconstitute(props: SettlementProps): Settlement {
    return new Settlement(props);
  }

  public isPayer(userId: string): boolean {
    return this.payerUserId === userId;
  }

  public counterpartyFor(userId: string): string | null {
    return this.isPayer(userId) ? this.receiverUserId : this.payerUserId;
  }
}
