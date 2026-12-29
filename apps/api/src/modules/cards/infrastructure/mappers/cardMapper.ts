import type { CardBrand } from '@bianchi-finance/shared';
import { CreditCard } from '../../domain/entities/creditCard.js';
import type { CardRecord } from '../schema.js';

export class CardMapper {
  public static toDomain(row: CardRecord): CreditCard {
    return CreditCard.reconstitute({
      id: row.id,
      ownerUserId: row.ownerUserId,
      name: row.name,
      brand: row.brand as CardBrand,
      closingDay: row.closingDay,
      dueDay: row.dueDay,
      currencyCode: row.currencyCode,
      archivedAt: row.archivedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
