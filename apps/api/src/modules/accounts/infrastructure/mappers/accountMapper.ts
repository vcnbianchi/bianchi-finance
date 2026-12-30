import type { BankCode, FinancialAccountType } from '@bianchi-finance/shared';
import { parseDbSafeIntCents } from '../../../../shared/infrastructure/database/moneyColumn.js';
import { FinancialAccount } from '../../domain/entities/financialAccount.js';
import type { AccountRecord } from '../schema.js';

export class AccountMapper {
  public static toDomain(row: AccountRecord): FinancialAccount {
    return FinancialAccount.reconstitute({
      id: row.id,
      ownerUserId: row.ownerUserId,
      name: row.name,
      type: row.type as FinancialAccountType,
      bankCode: row.bankCode as BankCode,
      branchNumber: row.branchNumber,
      accountNumber: row.accountNumber,
      accountDigit: row.accountDigit,
      initialBalanceCents: parseDbSafeIntCents(row.initialBalanceCents),
      currencyCode: row.currencyCode,
      archivedAt: row.archivedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
