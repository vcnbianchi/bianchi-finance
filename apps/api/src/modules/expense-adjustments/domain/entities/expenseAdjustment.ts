import { DEFAULT_CURRENCY_CODE, type ExpenseAdjustmentKind } from '@bianchi-finance/shared';
import { AggregateRoot } from '../../../../shared/domain/entities/aggregateRoot.js';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { IsoDate } from '../../../../shared/domain/value-objects/isoDate.js';
import { MoneyCents, validateDomainCurrencyCode } from '../../../../shared/domain/value-objects/moneyCents.js';

export interface ExpenseAdjustmentProps {
  id: string;
  ownerUserId: string;
  originalTransactionId: string;
  kind: ExpenseAdjustmentKind;
  description: string;
  amountCents: number;
  currencyCode: string;
  occurredOn: string;
  financialAccountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
  createdAt: Date;
}

export class ExpenseAdjustment extends AggregateRoot {
  public readonly id: string;
  public readonly ownerUserId: string;
  public readonly originalTransactionId: string;
  public readonly kind: ExpenseAdjustmentKind;
  public readonly description: string;
  public readonly amountCents: number;
  public readonly currencyCode: string;
  public readonly occurredOn: string;
  public readonly financialAccountId: string | null;
  public readonly creditCardId: string | null;
  public readonly statementId: string | null;
  public readonly createdAt: Date;

  private constructor(props: ExpenseAdjustmentProps) {
    super();
    this.id = props.id;
    this.ownerUserId = props.ownerUserId;
    this.originalTransactionId = props.originalTransactionId;
    this.kind = props.kind;
    this.description = props.description;
    this.amountCents = props.amountCents;
    this.currencyCode = props.currencyCode;
    this.occurredOn = props.occurredOn;
    this.financialAccountId = props.financialAccountId;
    this.creditCardId = props.creditCardId;
    this.statementId = props.statementId;
    this.createdAt = props.createdAt;
  }

  public static create(input: {
    ownerUserId: string;
    originalTransactionId: string;
    kind: ExpenseAdjustmentKind;
    description: string;
    amountCents: number;
    currencyCode?: string;
    occurredOn: string;
    financialAccountId: string | null;
    creditCardId: string | null;
    statementId: string | null;
    now: Date;
  }): ExpenseAdjustment {
    const trimmedDesc = input.description.trim();
    if (!trimmedDesc || trimmedDesc.length > 200) {
      throw new ValidationError('Informe uma descrição para o ajuste.', 'INVALID_ADJUSTMENT_DESCRIPTION');
    }

    const amount = MoneyCents.positive(input.amountCents, 'O valor do ajuste');
    const currencyCode = validateDomainCurrencyCode(input.currencyCode ?? DEFAULT_CURRENCY_CODE);
    const occurredOn = IsoDate.parse(input.occurredOn);

    if (input.kind === 'reimbursement') {
      if (!input.financialAccountId || input.statementId) {
        throw new ValidationError(
          'Reembolsos de terceiros devem ser creditados em uma conta financeira, não em cartão de crédito.',
          'INVALID_REIMBURSEMENT_DESTINATION',
        );
      }
    } else if (Boolean(input.financialAccountId) === Boolean(input.statementId)) {
      throw new ValidationError(
        'Selecione a conta financeira ou fatura de cartão para creditar o estorno.',
        'INVALID_REFUND_DESTINATION',
      );
    }

    return new ExpenseAdjustment({
      id: '',
      ownerUserId: input.ownerUserId,
      originalTransactionId: input.originalTransactionId,
      kind: input.kind,
      description: trimmedDesc,
      amountCents: amount.toNumber(),
      currencyCode,
      occurredOn: occurredOn.toString(),
      financialAccountId: input.financialAccountId,
      creditCardId: input.creditCardId,
      statementId: input.statementId,
      createdAt: input.now,
    });
  }

  public static reconstitute(props: ExpenseAdjustmentProps): ExpenseAdjustment {
    return new ExpenseAdjustment(props);
  }
}
