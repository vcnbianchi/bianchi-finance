import { DEFAULT_CURRENCY_CODE, type ImportBatchItemAction, type ImportBatchItemType } from '@bianchi-finance/shared';
import { MoneyCents, validateDomainCurrencyCode } from '../../../../shared/domain/value-objects/moneyCents.js';

export interface ImportBatchItemProps {
  id: string;
  importBatchId: string;
  ownerUserId: string;
  lineOrder: number;
  type: ImportBatchItemType;
  description: string;
  amountCents: number;
  currencyCode: string;
  occurredOn: string;
  financialAccountId: string | null;
  creditCardId: string | null;
  categoryId: string | null;
  possibleDuplicate: boolean;
  candidateTransactionId: string | null;
  importNaturalKey: string | null;
  action: ImportBatchItemAction;
  linkedTransactionId: string | null;
  createdTransactionId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export class ImportBatchItem {
  public readonly id: string;
  public readonly importBatchId: string;
  public readonly ownerUserId: string;
  public readonly lineOrder: number;
  public readonly type: ImportBatchItemType;
  public readonly description: string;
  public readonly amountCents: number;
  public readonly currencyCode: string;
  public readonly occurredOn: string;
  public readonly financialAccountId: string | null;
  public readonly creditCardId: string | null;
  public readonly categoryId: string | null;
  public readonly possibleDuplicate: boolean;
  public readonly candidateTransactionId: string | null;
  public readonly importNaturalKey: string | null;
  public readonly action: ImportBatchItemAction;
  public readonly linkedTransactionId: string | null;
  public readonly createdTransactionId: string | null;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  private constructor(props: ImportBatchItemProps) {
    this.id = props.id;
    this.importBatchId = props.importBatchId;
    this.ownerUserId = props.ownerUserId;
    this.lineOrder = props.lineOrder;
    this.type = props.type;
    this.description = props.description;
    this.amountCents = props.amountCents;
    this.currencyCode = props.currencyCode;
    this.occurredOn = props.occurredOn;
    this.financialAccountId = props.financialAccountId;
    this.creditCardId = props.creditCardId;
    this.categoryId = props.categoryId;
    this.possibleDuplicate = props.possibleDuplicate;
    this.candidateTransactionId = props.candidateTransactionId;
    this.importNaturalKey = props.importNaturalKey;
    this.action = props.action;
    this.linkedTransactionId = props.linkedTransactionId;
    this.createdTransactionId = props.createdTransactionId;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  public static create(input: {
    importBatchId: string;
    ownerUserId: string;
    lineOrder: number;
    type: ImportBatchItemType;
    description: string;
    amountCents: number;
    currencyCode?: string;
    occurredOn: string;
    financialAccountId: string | null;
    creditCardId: string | null;
    possibleDuplicate: boolean;
    candidateTransactionId: string | null;
    importNaturalKey?: string | null;
    action?: ImportBatchItemAction;
    now: Date;
  }): ImportBatchItem {
    const amount = MoneyCents.positive(input.amountCents, 'O valor do lançamento');
    const currencyCode = validateDomainCurrencyCode(input.currencyCode ?? DEFAULT_CURRENCY_CODE);
    return new ImportBatchItem({
      id: '',
      importBatchId: input.importBatchId,
      ownerUserId: input.ownerUserId,
      lineOrder: input.lineOrder,
      type: input.type,
      description: input.description,
      amountCents: amount.toNumber(),
      currencyCode,
      occurredOn: input.occurredOn,
      financialAccountId: input.financialAccountId,
      creditCardId: input.creditCardId,
      categoryId: null,
      possibleDuplicate: input.possibleDuplicate,
      candidateTransactionId: input.candidateTransactionId,
      importNaturalKey: input.importNaturalKey ?? null,
      action: input.action ?? 'import',
      linkedTransactionId: null,
      createdTransactionId: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  public static reconstitute(props: ImportBatchItemProps): ImportBatchItem {
    return new ImportBatchItem(props);
  }
}
