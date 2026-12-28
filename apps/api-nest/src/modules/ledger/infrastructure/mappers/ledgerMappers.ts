import type {
  BankCode,
  CardBrand,
  ExpenseAdjustmentKind,
  FinancialAccountType,
  SplitRule,
  StatementStatus,
  TransactionType,
} from '@bianchi-finance/shared';
import { Category } from '../../domain/entities/category.js';
import { CreditCard } from '../../domain/entities/creditCard.js';
import { ExpenseAdjustment } from '../../domain/entities/expenseAdjustment.js';
import { FinancialAccount } from '../../domain/entities/financialAccount.js';
import { InstallmentPurchase } from '../../domain/entities/installmentPurchase.js';
import { Statement } from '../../domain/entities/statement.js';
import { Transaction } from '../../domain/entities/transaction.js';
import type {
  CategoryRecord,
  CreditCardRecord,
  ExpenseAdjustmentRecord,
  FinancialAccountRecord,
  InstallmentPurchaseRecord,
  StatementRecord,
  TransactionRecord,
} from '../schema.js';

export class FinancialAccountMapper {
  public static toDomain(row: FinancialAccountRecord): FinancialAccount {
    return FinancialAccount.reconstitute({
      id: row.id,
      ownerUserId: row.ownerUserId,
      name: row.name,
      type: row.type as FinancialAccountType,
      bankCode: row.bankCode as BankCode,
      branchNumber: row.branchNumber,
      accountNumber: row.accountNumber,
      accountDigit: row.accountDigit,
      initialBalanceCents: Number(row.initialBalanceCents),
      currencyCode: row.currencyCode,
      archivedAt: row.archivedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}

export class CreditCardMapper {
  public static toDomain(row: CreditCardRecord): CreditCard {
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

export class StatementMapper {
  public static toDomain(row: StatementRecord): Statement {
    return Statement.reconstitute({
      id: row.id,
      creditCardId: row.creditCardId,
      ownerUserId: row.ownerUserId,
      referenceYear: row.referenceYear,
      referenceMonth: row.referenceMonth,
      closingDate: row.closingDate,
      dueDate: row.dueDate,
      status: row.status as StatementStatus,
      createdAt: row.createdAt,
    });
  }
}

export class CategoryMapper {
  public static toDomain(row: CategoryRecord): Category {
    return Category.reconstitute({
      id: row.id,
      ownerUserId: row.ownerUserId,
      name: row.name,
      nameNormalized: row.nameNormalized,
      isDefault: row.isDefault,
      archivedAt: row.archivedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}

export class InstallmentPurchaseMapper {
  public static toDomain(row: InstallmentPurchaseRecord): InstallmentPurchase {
    return InstallmentPurchase.reconstitute({
      id: row.id,
      ownerUserId: row.ownerUserId,
      creditCardId: row.creditCardId,
      categoryId: row.categoryId,
      description: row.description,
      totalAmountCents: Number(row.totalAmountCents),
      totalInstallments: row.totalInstallments,
      currencyCode: row.currencyCode,
      purchaseDate: row.purchaseDate,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}

export class TransactionMapper {
  public static toDomain(row: TransactionRecord, creditCardId: string | null): Transaction {
    return Transaction.reconstitute({
      id: row.id,
      ownerUserId: row.ownerUserId,
      type: row.type as TransactionType,
      description: row.description,
      amountCents: Number(row.amountCents),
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
      splitRule: (row.splitRule as SplitRule | null) ?? null,
      privateNotes: row.privateNotes,
      cancelledAt: row.cancelledAt,
      cancelledByUserId: row.cancelledByUserId,
      cancellationReason: row.cancellationReason,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}

export class ExpenseAdjustmentMapper {
  public static toDomain(
    row: ExpenseAdjustmentRecord,
    creditCardId: string | null,
  ): ExpenseAdjustment {
    return ExpenseAdjustment.reconstitute({
      id: row.id,
      ownerUserId: row.ownerUserId,
      originalTransactionId: row.originalTransactionId,
      kind: row.kind as ExpenseAdjustmentKind,
      description: row.description,
      amountCents: Number(row.amountCents),
      currencyCode: row.currencyCode,
      occurredOn: row.occurredOn,
      financialAccountId: row.financialAccountId,
      creditCardId,
      statementId: row.statementId,
      createdAt: row.createdAt,
    });
  }
}
