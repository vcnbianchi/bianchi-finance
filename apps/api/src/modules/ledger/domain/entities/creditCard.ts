import { DEFAULT_CURRENCY_CODE, type CardBrand } from '@bianchi-finance/shared';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';

export interface CreditCardProps {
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
}

function assertValidDay(day: number, label: string): void {
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    throw new ValidationError(`${label} inválido.`, 'INVALID_CARD_DAY');
  }
}

export class CreditCard {
  public readonly id: string;
  public readonly ownerUserId: string;
  public readonly name: string;
  public readonly brand: CardBrand;
  public readonly closingDay: number;
  public readonly dueDay: number;
  public readonly currencyCode: string;
  public readonly archivedAt: Date | null;
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  private constructor(props: CreditCardProps) {
    this.id = props.id;
    this.ownerUserId = props.ownerUserId;
    this.name = props.name;
    this.brand = props.brand;
    this.closingDay = props.closingDay;
    this.dueDay = props.dueDay;
    this.currencyCode = props.currencyCode;
    this.archivedAt = props.archivedAt;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  public static create(input: {
    ownerUserId: string;
    name: string;
    brand: CardBrand;
    closingDay: number;
    dueDay: number;
    now: Date;
  }): CreditCard {
    const trimmedName = input.name.trim();
    if (!trimmedName || trimmedName.length > 100) {
      throw new ValidationError('Informe o nome do cartão.', 'INVALID_CARD_NAME');
    }
    assertValidDay(input.closingDay, 'Dia de fechamento');
    assertValidDay(input.dueDay, 'Dia de vencimento');

    return new CreditCard({
      id: '',
      ownerUserId: input.ownerUserId,
      name: trimmedName,
      brand: input.brand,
      closingDay: input.closingDay,
      dueDay: input.dueDay,
      currencyCode: DEFAULT_CURRENCY_CODE,
      archivedAt: null,
      createdAt: input.now,
      updatedAt: input.now,
    });
  }

  public static reconstitute(props: CreditCardProps): CreditCard {
    return new CreditCard(props);
  }

  public update(
    patch: { name?: string; brand?: CardBrand; closingDay?: number; dueDay?: number },
    now: Date,
  ): CreditCard {
    const nextName = patch.name !== undefined ? patch.name.trim() : this.name;
    if (!nextName || nextName.length > 100) {
      throw new ValidationError('Informe o nome do cartão.', 'INVALID_CARD_NAME');
    }
    const nextClosingDay = patch.closingDay ?? this.closingDay;
    const nextDueDay = patch.dueDay ?? this.dueDay;
    assertValidDay(nextClosingDay, 'Dia de fechamento');
    assertValidDay(nextDueDay, 'Dia de vencimento');

    return new CreditCard({
      ...this,
      name: nextName,
      brand: patch.brand ?? this.brand,
      closingDay: nextClosingDay,
      dueDay: nextDueDay,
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
