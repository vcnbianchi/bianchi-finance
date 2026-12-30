import type { ExpenseAdjustmentKind } from '@bianchi-finance/shared';
import { parseDbSafeIntCents } from '../../../../shared/infrastructure/database/moneyColumn.js';
import { ExpenseAdjustment } from '../../domain/entities/expenseAdjustment.js';
import type { ExpenseAdjustmentRecord } from '../schema.js';

export class ExpenseAdjustmentMapper {
  public static toDomain(row: ExpenseAdjustmentRecord, creditCardId: string | null = null): ExpenseAdjustment {
    return ExpenseAdjustment.reconstitute({
      id: row.id,
      ownerUserId: row.ownerUserId,
      originalTransactionId: row.originalTransactionId,
      kind: row.kind as ExpenseAdjustmentKind,
      description: row.description,
      amountCents: parseDbSafeIntCents(row.amountCents),
      currencyCode: row.currencyCode,
      occurredOn: row.occurredOn,
      financialAccountId: row.financialAccountId,
      creditCardId,
      statementId: row.statementId,
      createdAt: row.createdAt,
    });
  }
}
