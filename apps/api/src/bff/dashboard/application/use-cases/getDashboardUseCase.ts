import {
  DEFAULT_CURRENCY_CODE,
  DEFAULT_TIMEZONE,
  safeAddCents,
  safeSubtractCents,
  type DashboardResponse,
} from '@bianchi-finance/shared';
import type { AccountPort } from '../../../../modules/accounts/index.js';
import type { CategoryPort } from '../../../../modules/categories/index.js';
import type { SettlementQueryPort } from '../../../../modules/settlements/index.js';
import type { StatementPort } from '../../../../modules/statements/index.js';
import type { TransactionSharePort } from '../../../../modules/transaction-shares/index.js';
import type { TransactionQueryPort } from '../../../../modules/transactions/index.js';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import {
  aggregateMonthlyDashboardMetrics,
  computeGuestEffectiveAmountCents,
  computeOwnerEffectiveAmountCents,
  type EffectivePersonalEntry,
} from '../../domain/services/effectiveAmountCalculator.js';

export interface GetDashboardInput {
  actorUserId: string;
  year?: number;
  month?: number;
  referenceTimeZone?: string;
  currencyCode?: string;
}

export class GetDashboardUseCase {
  constructor(
    private readonly accountPort: AccountPort,
    private readonly categoryPort: CategoryPort,
    private readonly statementPort: StatementPort,
    private readonly transactionQueryPort: TransactionQueryPort,
    private readonly transactionSharePort: TransactionSharePort,
    private readonly settlementQueryPort: SettlementQueryPort,
    private readonly clock: Clock,
  ) {}

  public async execute(input: GetDashboardInput): Promise<DashboardResponse> {
    const referenceTimeZone = input.referenceTimeZone ?? DEFAULT_TIMEZONE;
    const dashboardCurrencyCode = input.currencyCode ?? DEFAULT_CURRENCY_CODE;

    let referenceYear: number;
    let referenceMonth: number;
    if (input.year !== undefined && input.month !== undefined) {
      referenceYear = input.year;
      referenceMonth = input.month;
    } else {
      const [todayYear, todayMonth] = this.clock.todayIsoDate(referenceTimeZone).split('-').map(Number) as [
        number,
        number,
      ];
      referenceYear = todayYear;
      referenceMonth = todayMonth;
    }

    const [accounts, ownedMonthlyTxs, guestConfirmedShares, categoryNamesById, statements, participantBalances] =
      await Promise.all([
        this.accountPort.listActiveAccountsWithBalances(input.actorUserId),
        this.transactionQueryPort.listOwnedMonthlyTransactions(input.actorUserId, referenceYear, referenceMonth),
        this.transactionSharePort.findConfirmedGuestSharesForUser(input.actorUserId),
        this.categoryPort.getCategoryNamesByOwner(input.actorUserId),
        this.statementPort.listDashboardStatementsForMonth(
          input.actorUserId,
          referenceYear,
          referenceMonth,
          referenceTimeZone,
        ),
        this.settlementQueryPort.listParticipantBalances(input.actorUserId),
      ]);

    const sharedOwnedTxIds = ownedMonthlyTxs.filter((tx) => tx.isShared).map((tx) => tx.id);
    const guestTxIds = Array.from(new Set(guestConfirmedShares.map((s) => s.transactionId)));

    const [nonOwnerSharesOnOwnedTxs, guestTxMetaMap] = await Promise.all([
      this.transactionSharePort.findConfirmedNonOwnerSharesByTransactionIds(sharedOwnedTxIds),
      this.transactionQueryPort.findMetadataByIds(guestTxIds),
    ]);

    const nonOwnerExpenseNetByTxId = new Map<string, number>();
    const nonOwnerIncomeConfirmedByTxId = new Map<string, number>();
    for (const share of nonOwnerSharesOnOwnedTxs) {
      const expenseNet = Math.max(
        0,
        safeSubtractCents(share.confirmedShareAmountCents, share.refundedShareAmountCents),
      );
      nonOwnerExpenseNetByTxId.set(
        share.transactionId,
        safeAddCents(nonOwnerExpenseNetByTxId.get(share.transactionId) ?? 0, expenseNet),
      );
      nonOwnerIncomeConfirmedByTxId.set(
        share.transactionId,
        safeAddCents(nonOwnerIncomeConfirmedByTxId.get(share.transactionId) ?? 0, share.confirmedShareAmountCents),
      );
    }

    const effectiveEntries: EffectivePersonalEntry[] = [];

    for (const tx of ownedMonthlyTxs) {
      if (tx.currencyCode !== dashboardCurrencyCode) {
        continue;
      }
      const nonOwnerNet =
        tx.type === 'expense'
          ? (nonOwnerExpenseNetByTxId.get(tx.id) ?? 0)
          : (nonOwnerIncomeConfirmedByTxId.get(tx.id) ?? 0);

      effectiveEntries.push({
        type: tx.type,
        categoryId: tx.categoryId,
        effectiveAmountCents: computeOwnerEffectiveAmountCents({
          type: tx.type,
          amountCents: tx.amountCents,
          totalAdjustmentsCents: tx.totalAdjustmentsCents,
          isShared: tx.isShared,
          nonOwnerNetConfirmedSharesCents: nonOwnerNet,
        }),
      });
    }

    const targetPrefix = `${referenceYear}-${String(referenceMonth).padStart(2, '0')}-`;
    for (const share of guestConfirmedShares) {
      const meta = guestTxMetaMap.get(share.transactionId);
      if (
        !meta ||
        meta.cancelledAt !== null ||
        !meta.isShared ||
        meta.currencyCode !== dashboardCurrencyCode ||
        !meta.occurredOn.startsWith(targetPrefix)
      ) {
        continue;
      }

      effectiveEntries.push({
        type: meta.type,
        categoryId: share.categoryId,
        effectiveAmountCents: computeGuestEffectiveAmountCents({
          type: meta.type,
          confirmedShareAmountCents: share.confirmedShareAmountCents,
          refundedShareAmountCents: share.refundedShareAmountCents,
        }),
      });
    }

    const { monthlySummary, expensesByCategory } = aggregateMonthlyDashboardMetrics(
      effectiveEntries,
      categoryNamesById,
    );

    const consolidatedBalanceCents = accounts
      .filter((acc) => acc.currencyCode === dashboardCurrencyCode)
      .reduce((sum, acc) => safeAddCents(sum, acc.currentBalanceCents), 0);
    const sameCurrencyStatements = statements.filter((stmt) => stmt.currencyCode === dashboardCurrencyCode);
    const totalStatementsExpensesCents = sameCurrencyStatements.reduce(
      (sum, stmt) => safeAddCents(sum, stmt.totalExpensesCents),
      0,
    );
    const totalStatementsRemainingCents = sameCurrencyStatements.reduce(
      (sum, stmt) => safeAddCents(sum, stmt.remainingBalanceCents),
      0,
    );
    const sameCurrencyBalances = participantBalances.filter((item) => item.currencyCode === dashboardCurrencyCode);
    const totalReceivableCents = sameCurrencyBalances.reduce(
      (sum, item) => (item.netBalanceCents > 0 ? safeAddCents(sum, item.netBalanceCents) : sum),
      0,
    );
    const totalPayableCents = sameCurrencyBalances.reduce(
      (sum, item) => (item.netBalanceCents < 0 ? safeAddCents(sum, Math.abs(item.netBalanceCents)) : sum),
      0,
    );

    return {
      referenceYear,
      referenceMonth,
      currencyCode: dashboardCurrencyCode,
      consolidatedBalanceCents,
      accounts,
      monthlySummary,
      expensesByCategory,
      statements,
      totalStatementsExpensesCents,
      totalStatementsRemainingCents,
      participantBalances,
      totalReceivableCents,
      totalPayableCents,
    };
  }
}
