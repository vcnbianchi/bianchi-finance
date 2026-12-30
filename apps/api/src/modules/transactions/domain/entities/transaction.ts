import { API_ERROR_CODES, DEFAULT_CURRENCY_CODE, type SplitRule, type TransactionType } from '@bianchi-finance/shared';
import { AggregateRoot } from '../../../../shared/domain/entities/aggregateRoot.js';
import { ConflictError, ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { IsoDate } from '../../../../shared/domain/value-objects/isoDate.js';
import { MoneyCents, validateDomainCurrencyCode } from '../../../../shared/domain/value-objects/moneyCents.js';

export interface TransactionProps {
  id: string;
  ownerUserId: string | null;
  type: TransactionType;
  description: string;
  amountCents: number;
  currencyCode: string;
  occurredOn: string;
  financialAccountId: string | null;
  destinationFinancialAccountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
  categoryId: string | null;
  installmentPurchaseId: string | null;
  installmentNumber: number | null;
  totalInstallments: number | null;
  importedDocumentId: string | null;
  importNaturalKey: string | null;
  splitRule: SplitRule | null;
  privateNotes: string | null;
  version: number;
  cancelledAt: Date | null;
  cancelledByUserId: string | null;
  cancellationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export class Transaction extends AggregateRoot {
  public readonly id: string;
  public readonly ownerUserId: string | null;
  public readonly type: TransactionType;
  public readonly description: string;
  public readonly amountCents: number;
  public readonly currencyCode: string;
  public readonly occurredOn: string;
  public readonly financialAccountId: string | null;
  public readonly destinationFinancialAccountId: string | null;
  public readonly creditCardId: string | null;
  public readonly statementId: string | null;
  public readonly categoryId: string | null;
  public readonly installmentPurchaseId: string | null;
  public readonly installmentNumber: number | null;
  public readonly totalInstallments: number | null;
  public readonly importedDocumentId: string | null;
  public readonly importNaturalKey: string | null;
  public readonly splitRule: SplitRule | null;
  public readonly privateNotes: string | null;
  public readonly version: number;
  public readonly cancelledAt: Date | null;
  public readonly cancelledByUserId: string | null;
  public readonly cancellationReason: string | null;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  private constructor(props: TransactionProps) {
    super();
    this.id = props.id;
    this.ownerUserId = props.ownerUserId;
    this.type = props.type;
    this.description = props.description;
    this.amountCents = props.amountCents;
    this.currencyCode = props.currencyCode;
    this.occurredOn = props.occurredOn;
    this.financialAccountId = props.financialAccountId;
    this.destinationFinancialAccountId = props.destinationFinancialAccountId;
    this.creditCardId = props.creditCardId;
    this.statementId = props.statementId;
    this.categoryId = props.categoryId;
    this.installmentPurchaseId = props.installmentPurchaseId;
    this.installmentNumber = props.installmentNumber;
    this.totalInstallments = props.totalInstallments;
    this.importedDocumentId = props.importedDocumentId;
    this.importNaturalKey = props.importNaturalKey;
    this.splitRule = props.splitRule;
    this.privateNotes = props.privateNotes;
    this.version = props.version;
    this.cancelledAt = props.cancelledAt;
    this.cancelledByUserId = props.cancelledByUserId;
    this.cancellationReason = props.cancellationReason;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  public static create(input: {
    ownerUserId: string;
    type: TransactionType;
    description: string;
    amountCents: number;
    currencyCode?: string;
    occurredOn: string;
    financialAccountId: string | null;
    destinationFinancialAccountId: string | null;
    creditCardId: string | null;
    statementId: string | null;
    categoryId: string | null;
    installmentPurchaseId?: string | null;
    installmentNumber?: number | null;
    totalInstallments?: number | null;
    importedDocumentId?: string | null;
    importNaturalKey?: string | null;
    now: Date;
  }): Transaction {
    const trimmedDesc = input.description.trim();
    if (!trimmedDesc || trimmedDesc.length > 200) {
      throw new ValidationError('Informe a descrição da transação.', 'INVALID_TRANSACTION_DESCRIPTION');
    }
    const amount = MoneyCents.positive(input.amountCents, 'O valor da transação');
    const currencyCode = validateDomainCurrencyCode(input.currencyCode ?? DEFAULT_CURRENCY_CODE);
    const occurredOn = IsoDate.parse(input.occurredOn);

    return new Transaction({
      id: '',
      ownerUserId: input.ownerUserId,
      type: input.type,
      description: trimmedDesc,
      amountCents: amount.toNumber(),
      currencyCode,
      occurredOn: occurredOn.toString(),
      financialAccountId: input.financialAccountId,
      destinationFinancialAccountId: input.destinationFinancialAccountId,
      creditCardId: input.creditCardId,
      statementId: input.statementId,
      categoryId: input.categoryId,
      installmentPurchaseId: input.installmentPurchaseId ?? null,
      installmentNumber: input.installmentNumber ?? null,
      totalInstallments: input.totalInstallments ?? null,
      importedDocumentId: input.importedDocumentId ?? null,
      importNaturalKey: input.importNaturalKey ?? null,
      splitRule: null,
      privateNotes: null,
      version: 1,
      cancelledAt: null,
      cancelledByUserId: null,
      cancellationReason: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  public static reconstitute(props: TransactionProps): Transaction {
    return new Transaction(props);
  }

  public withCreditCardId(creditCardId: string | null): Transaction {
    return new Transaction({ ...this, creditCardId });
  }

  public isShared(): boolean {
    return this.splitRule !== null;
  }

  public isCancelled(): boolean {
    return this.cancelledAt !== null;
  }

  public isInstallment(): boolean {
    return this.installmentPurchaseId !== null;
  }

  public assertExpectedVersion(expectedVersion?: number): void {
    if (expectedVersion !== undefined && this.version !== expectedVersion) {
      throw new ConflictError(
        'Esta transação foi alterada recentemente. Recarregue os dados antes de salvar novamente.',
        API_ERROR_CODES.VERSION_CONFLICT,
        {
          expectedVersion,
          currentVersion: this.version,
        },
      );
    }
  }

  public assertCanBeUpdated(patch: {
    type?: TransactionType;
    amountCents?: number;
    occurredOn?: string;
    financialAccountId?: string | null;
    destinationFinancialAccountId?: string | null;
    creditCardId?: string | null;
    statementId?: string | null;
  }): void {
    if (this.isCancelled()) {
      throw new ConflictError(
        'Esta transação compartilhada foi cancelada e não pode ser editada.',
        'SHARED_TRANSACTION_CANCELLED',
      );
    }

    if (this.isInstallment()) {
      const forbiddenStructuralEdit =
        (patch.type !== undefined && patch.type !== this.type) ||
        (patch.amountCents !== undefined && patch.amountCents !== this.amountCents) ||
        (patch.occurredOn !== undefined && patch.occurredOn !== this.occurredOn) ||
        (patch.financialAccountId !== undefined && patch.financialAccountId !== null) ||
        (patch.destinationFinancialAccountId !== undefined && patch.destinationFinancialAccountId !== null) ||
        (patch.creditCardId !== undefined && patch.creditCardId !== this.creditCardId) ||
        (patch.statementId !== undefined && patch.statementId !== this.statementId);

      if (forbiddenStructuralEdit) {
        throw new ValidationError(
          'Para preservar a soma exata das parcelas, apenas descrição e categoria podem ser alteradas em uma parcela. Para mudar valor, data ou cartão, exclua e cadastre novamente a compra parcelada.',
          'INSTALLMENT_STRUCTURAL_EDIT_FORBIDDEN',
        );
      }
    }

    if (this.isShared()) {
      const forbiddenSharedEdit =
        (patch.type !== undefined && patch.type !== this.type) ||
        (patch.amountCents !== undefined && patch.amountCents !== this.amountCents);

      if (forbiddenSharedEdit) {
        throw new ConflictError(
          'Esta transação está compartilhada. Para preservar a soma exata das cotas, não altere tipo ou valor total por aqui; utilize a tela de Transações Compartilhadas.',
          'SHARED_TRANSACTION_AMOUNT_OR_TYPE_LOCKED',
        );
      }
    }
  }

  public assertCanBeDeletedDirectly(): void {
    if (this.isInstallment()) {
      throw new ValidationError(
        'Não é possível excluir uma parcela isoladamente. Abra os detalhes da compra parcelada para excluí-la por completo.',
        'INSTALLMENT_DELETE_FORBIDDEN',
      );
    }

    if (this.isShared() && this.isCancelled()) {
      throw new ConflictError(
        'Esta transação compartilhada já foi cancelada e permanece registrada para preservação do histórico e acertos.',
        'SHARED_TRANSACTION_ALREADY_CANCELLED',
      );
    }
  }
}
