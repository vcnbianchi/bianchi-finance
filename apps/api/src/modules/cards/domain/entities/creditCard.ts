import { DEFAULT_CURRENCY_CODE, type CardBrand } from '@bianchi-finance/shared';
import { AggregateRoot } from '../../../../shared/domain/entities/aggregateRoot.js';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { validateDomainCurrencyCode } from '../../../../shared/domain/value-objects/moneyCents.js';
import { BillingCycle } from '../value-objects/billingCycle.js';

export interface CreditCardProps {
  id: string;
  ownerUserId: string;
  name: string;
  brand: CardBrand;
  billingCycle: BillingCycle;
  currencyCode: string;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export class CreditCard extends AggregateRoot {
  public readonly id: string;
  public readonly ownerUserId: string;
  public readonly name: string;
  public readonly brand: CardBrand;
  public readonly billingCycle: BillingCycle;
  public readonly currencyCode: string;
  public readonly archivedAt: Date | null;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  private constructor(props: CreditCardProps) {
    super();
    this.id = props.id;
    this.ownerUserId = props.ownerUserId;
    this.name = props.name;
    this.brand = props.brand;
    this.billingCycle = props.billingCycle;
    this.currencyCode = props.currencyCode;
    this.archivedAt = props.archivedAt;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  public get closingDay(): number {
    return this.billingCycle.closingDay;
  }

  public get dueDay(): number {
    return this.billingCycle.dueDay;
  }

  public static create(input: {
    ownerUserId: string;
    name: string;
    brand: CardBrand;
    closingDay: number;
    dueDay: number;
    currencyCode?: string;
    now: Date;
  }): CreditCard {
    const trimmedName = input.name.trim();
    if (!trimmedName || trimmedName.length > 100) {
      throw new ValidationError('Informe o nome do cartão.', 'INVALID_CARD_NAME');
    }
    const billingCycle = BillingCycle.create(input.closingDay, input.dueDay);
    const currencyCode = validateDomainCurrencyCode(input.currencyCode ?? DEFAULT_CURRENCY_CODE);

    return new CreditCard({
      id: '',
      ownerUserId: input.ownerUserId,
      name: trimmedName,
      brand: input.brand,
      billingCycle,
      currencyCode,
      archivedAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  public static reconstitute(props: {
    id: string;
    ownerUserId: string;
    name: string;
    brand: CardBrand;
    closingDay: number;
    dueDay: number;
    currencyCode: string;
    archivedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): CreditCard {
    return new CreditCard({
      id: props.id,
      ownerUserId: props.ownerUserId,
      name: props.name,
      brand: props.brand,
      billingCycle: BillingCycle.create(props.closingDay, props.dueDay),
      currencyCode: props.currencyCode,
      archivedAt: props.archivedAt,
      createdAt: props.createdAt,
      updatedAt: props.updatedAt,
    });
  }

  public update(
    patch: { name?: string; brand?: CardBrand; closingDay?: number; dueDay?: number },
    now: Date,
  ): CreditCard {
    const nextName = patch.name !== undefined ? patch.name.trim() : this.name;
    if (!nextName || nextName.length > 100) {
      throw new ValidationError('Informe o nome do cartão.', 'INVALID_CARD_NAME');
    }
    const nextCycle = BillingCycle.create(patch.closingDay ?? this.closingDay, patch.dueDay ?? this.dueDay);

    return new CreditCard({
      ...this,
      name: nextName,
      brand: patch.brand ?? this.brand,
      billingCycle: nextCycle,
      updatedAt: now,
    });
  }

  public archive(now: Date): CreditCard {
    return new CreditCard({ ...this, archivedAt: now, updatedAt: now });
  }

  public unarchive(now: Date): CreditCard {
    return new CreditCard({ ...this, archivedAt: null, updatedAt: now });
  }
}
