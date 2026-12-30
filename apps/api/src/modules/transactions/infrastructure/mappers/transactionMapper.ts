import type { SplitRule, TransactionType } from '@bianchi-finance/shared';
import { parseDbSafeIntCents } from '../../../../shared/infrastructure/database/moneyColumn.js';
import { Transaction } from '../../domain/entities/transaction.js';
import type { TransactionRecord } from '../schema.js';

export class TransactionMapper {
  public static toDomain(row: TransactionRecord, creditCardId: string | null = null): Transaction {
    return Transaction.reconstitute({
      id: row.id,
      ownerUserId: row.ownerUserId,
      type: row.type as TransactionType,
      description: row.description,
      amountCents: parseDbSafeIntCents(row.amountCents),
      currencyCode: row.currencyCode,
      occurredOn: row.occurredOn,
      financialAccountId: row.financialAccountId,
      destinationFinancialAccountId: row.destinationFinancialAccountId,
      creditCardId,
      statementId: row.statementId,
      categoryId: row.categoryId,
      installmentPurchaseId: row.installmentPurchaseId,
      installmentNumber: row.installmentNumber,
      totalInstallments: row.totalInstallments,
      importedDocumentId: row.importedDocumentId,
      importNaturalKey: row.importNaturalKey,
      splitRule: (row.splitRule as SplitRule | null) ?? null,
      privateNotes: row.privateNotes,
      version: row.version,
      cancelledAt: row.cancelledAt,
      cancelledByUserId: row.cancelledByUserId,
      cancellationReason: row.cancellationReason,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
