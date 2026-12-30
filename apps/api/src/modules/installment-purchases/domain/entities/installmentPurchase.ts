import { DEFAULT_CURRENCY_CODE, MAX_INSTALLMENTS, MIN_INSTALLMENTS } from '@bianchi-finance/shared';
import { AggregateRoot } from '../../../../shared/domain/entities/aggregateRoot.js';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { IsoDate } from '../../../../shared/domain/value-objects/isoDate.js';
import { MoneyCents, validateDomainCurrencyCode } from '../../../../shared/domain/value-objects/moneyCents.js';

export interface InstallmentPurchaseProps {
  id: string;
  ownerUserId: string;
  creditCardId: string;
  categoryId: string | null;
  description: string;
  totalAmountCents: number;
  totalInstallments: number;
  currencyCode: string;
  purchaseDate: string;
  createdAt: Date;
  updatedAt: Date;
}

export class InstallmentPurchase extends AggregateRoot {
  public readonly id: string;
  public readonly ownerUserId: string;
  public readonly creditCardId: string;
  public readonly categoryId: string | null;
  public readonly description: string;
  public readonly totalAmountCents: number;
  public readonly totalInstallments: number;
  public readonly currencyCode: string;
  public readonly purchaseDate: string;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  private constructor(props: InstallmentPurchaseProps) {
    super();
    this.id = props.id;
    this.ownerUserId = props.ownerUserId;
    this.creditCardId = props.creditCardId;
    this.categoryId = props.categoryId;
    this.description = props.description;
    this.totalAmountCents = props.totalAmountCents;
    this.totalInstallments = props.totalInstallments;
    this.currencyCode = props.currencyCode;
    this.purchaseDate = props.purchaseDate;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  public static create(input: {
    ownerUserId: string;
    creditCardId: string;
    categoryId: string | null;
    description: string;
    totalAmountCents: number;
    totalInstallments: number;
    currencyCode?: string;
    purchaseDate: string;
    now: Date;
  }): InstallmentPurchase {
    const trimmedDescription = input.description.trim();
    if (!trimmedDescription || trimmedDescription.length > 200) {
      throw new ValidationError('Informe a descrição da compra parcelada.', 'INVALID_INSTALLMENT_DESCRIPTION');
    }

    const totalAmount = MoneyCents.positive(input.totalAmountCents, 'O valor total');
    if (
      !Number.isInteger(input.totalInstallments) ||
      input.totalInstallments < MIN_INSTALLMENTS ||
      input.totalInstallments > MAX_INSTALLMENTS
    ) {
      throw new ValidationError(
        `O número de parcelas deve estar entre ${MIN_INSTALLMENTS} e ${MAX_INSTALLMENTS}.`,
        'INVALID_INSTALLMENT_COUNT',
      );
    }
    if (totalAmount.toNumber() < input.totalInstallments) {
      throw new ValidationError(
        'O valor total deve ser suficiente para gerar ao menos R$ 0,01 por parcela.',
        'INSTALLMENT_AMOUNT_TOO_SMALL',
      );
    }

    const purchaseDate = IsoDate.parse(input.purchaseDate);
    const currencyCode = validateDomainCurrencyCode(input.currencyCode ?? DEFAULT_CURRENCY_CODE);

    return new InstallmentPurchase({
      id: '',
      ownerUserId: input.ownerUserId,
      creditCardId: input.creditCardId,
      categoryId: input.categoryId,
      description: trimmedDescription,
      totalAmountCents: totalAmount.toNumber(),
      totalInstallments: input.totalInstallments,
      currencyCode,
      purchaseDate: purchaseDate.toString(),
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  public static reconstitute(props: InstallmentPurchaseProps): InstallmentPurchase {
    return new InstallmentPurchase(props);
  }
}
