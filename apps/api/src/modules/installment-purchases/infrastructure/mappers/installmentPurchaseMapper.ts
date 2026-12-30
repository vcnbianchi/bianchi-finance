import { parseDbSafeIntCents } from '../../../../shared/infrastructure/database/moneyColumn.js';
import { InstallmentPurchase } from '../../domain/entities/installmentPurchase.js';
import type { InstallmentPurchaseRecord } from '../schema.js';

export class InstallmentPurchaseMapper {
  public static toDomain(row: InstallmentPurchaseRecord): InstallmentPurchase {
    return InstallmentPurchase.reconstitute({
      id: row.id,
      ownerUserId: row.ownerUserId,
      creditCardId: row.creditCardId,
      categoryId: row.categoryId,
      description: row.description,
      totalAmountCents: parseDbSafeIntCents(row.totalAmountCents),
      totalInstallments: row.totalInstallments,
      currencyCode: row.currencyCode,
      purchaseDate: row.purchaseDate,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
