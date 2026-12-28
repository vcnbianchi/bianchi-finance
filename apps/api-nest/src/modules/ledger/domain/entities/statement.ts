import type { StatementStatus } from '@bianchi-finance/shared';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { IsoDate } from '../../../../shared/domain/value-objects/isoDate.js';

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

export class Statement {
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
}
