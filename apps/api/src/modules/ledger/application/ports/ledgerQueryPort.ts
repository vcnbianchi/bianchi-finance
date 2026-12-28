import type {
  DashboardAccountBalanceDto,
  DashboardStatementSummaryDto,
} from '@bianchi-finance/shared';

export interface OwnedMonthlyTransactionInput {
  id: string;
  type: 'income' | 'expense';
  categoryId: string | null;
  amountCents: number;
  totalAdjustmentsCents: number;
  isShared: boolean;
}

export interface ReportingTransactionMetadata {
  id: string;
  occurredOn: string;
  type: 'income' | 'expense';
  isShared: boolean;
  cancelledAt: Date | null;
}

/**
 * Public read-only query port exposed by Ledger so Reporting (Fatia 5) can build
 * personal dashboards and Effective Amount aggregations without importing Drizzle schemas (ADR-0005 / ADR-0006).
 */
export interface LedgerQueryPort {
  listActiveAccountsWithBalances(ownerUserId: string): Promise<DashboardAccountBalanceDto[]>;
  listOwnedMonthlyTransactions(
    ownerUserId: string,
    referenceYear: number,
    referenceMonth: number,
  ): Promise<OwnedMonthlyTransactionInput[]>;
  findTransactionMetadataByIds(
    transactionIds: readonly string[],
  ): Promise<Map<string, ReportingTransactionMetadata>>;
  getCategoryNamesByOwner(ownerUserId: string): Promise<Map<string, string>>;
  listDashboardStatementsForMonth(
    ownerUserId: string,
    referenceYear: number,
    referenceMonth: number,
  ): Promise<DashboardStatementSummaryDto[]>;
}
