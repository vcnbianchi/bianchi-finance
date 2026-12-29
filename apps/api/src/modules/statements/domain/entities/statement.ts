import type { StatementStatus } from '@bianchi-finance/shared';
import { AggregateRoot } from '../../../../shared/domain/entities/aggregateRoot.js';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { IsoDate } from '../../../../shared/domain/value-objects/isoDate.js';

export interface StatementTotals {
  totalExpensesCents: number;
  refundCreditsCents: number;
  paidAmountCents: number;
  remainingBalanceCents: number;
  status: StatementStatus;
}

export function computeStatementTotals(input: {
  closingDate: string;
  todayIsoBrt: string;
  totalExpensesCents: number;
  refundCreditsCents: number;
  paidAmountCents: number;
}): StatementTotals {
  const remainingBalanceCents =
    input.totalExpensesCents - input.paidAmountCents - input.refundCreditsCents;

  let status: StatementStatus;
  if (
    input.totalExpensesCents > 0 &&
    input.paidAmountCents + input.refundCreditsCents >= input.totalExpensesCents
  ) {
    status = 'paid';
  } else if (input.todayIsoBrt > input.closingDate) {
    status = 'closed';
  } else {
    status = 'open';
  }

  return {
    totalExpensesCents: input.totalExpensesCents,
    refundCreditsCents: input.refundCreditsCents,
    paidAmountCents: input.paidAmountCents,
    remainingBalanceCents,
    status,
  };
}

export interface StatementProps {
  id: string;
  creditCardId: string;
  ownerUserId: string;
  referenceYear: number;
  referenceMonth: number;
  closingDate: string;
  dueDate: string;
  status: StatementStatus;
  createdAt: Date;
}

export class Statement extends AggregateRoot {
  public readonly id: string;
  public readonly creditCardId: string;
  public readonly ownerUserId: string;
  public readonly referenceYear: number;
  public readonly referenceMonth: number;
  public readonly closingDate: string;
  public readonly dueDate: string;
  public readonly status: StatementStatus;
  public readonly createdAt: Date;

  private constructor(props: StatementProps) {
    super();
    this.id = props.id;
    this.creditCardId = props.creditCardId;
    this.ownerUserId = props.ownerUserId;
    this.referenceYear = props.referenceYear;
    this.referenceMonth = props.referenceMonth;
    this.closingDate = props.closingDate;
    this.dueDate = props.dueDate;
    this.status = props.status;
    this.createdAt = props.createdAt;
  }

  public static create(input: {
    creditCardId: string;
    ownerUserId: string;
    referenceYear: number;
    referenceMonth: number;
    closingDate: string;
    dueDate: string;
    now: Date;
  }): Statement {
    const closing = IsoDate.parse(input.closingDate);
    const due = IsoDate.parse(input.dueDate);
    if (due.compareTo(closing) < 0) {
      throw new ValidationError(
        'A data de vencimento da fatura deve ser igual ou posterior ao fechamento.',
        'INVALID_STATEMENT_DATES',
      );
    }

    return new Statement({
      id: '',
      creditCardId: input.creditCardId,
      ownerUserId: input.ownerUserId,
      referenceYear: input.referenceYear,
      referenceMonth: input.referenceMonth,
      closingDate: closing.toString(),
      dueDate: due.toString(),
      status: 'open',
      createdAt: input.now,
    });
  }

  public static reconstitute(props: StatementProps): Statement {
    return new Statement(props);
  }

  public computeTotals(params: {
    todayIsoBrt: string;
    totalExpensesCents: number;
    refundCreditsCents: number;
    paidAmountCents: number;
  }): StatementTotals {
    return computeStatementTotals({
      closingDate: this.closingDate,
      ...params,
    });
  }
}
