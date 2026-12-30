import { parseDbSafeIntCents } from '../../../../shared/infrastructure/database/moneyColumn.js';
import { Settlement } from '../../domain/entities/settlement.js';
import type { SettlementRecord } from '../schema.js';

export class SettlementMapper {
  public static toDomain(row: SettlementRecord): Settlement {
    return Settlement.reconstitute({
      id: row.id,
      payerUserId: row.payerUserId,
      receiverUserId: row.receiverUserId,
      transactionId: row.transactionId,
      amountCents: parseDbSafeIntCents(row.amountCents),
      currencyCode: row.currencyCode,
      payerFinancialAccountId: row.payerFinancialAccountId,
      receiverFinancialAccountId: row.receiverFinancialAccountId,
      settledOn: row.settledOn,
      notes: row.notes,
      createdByUserId: row.createdByUserId,
      createdAt: row.createdAt,
    });
  }
}
