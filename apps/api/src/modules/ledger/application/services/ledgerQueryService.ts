import type {
  DashboardAccountBalanceDto,
  DashboardStatementSummaryDto,
} from '@bianchi-finance/shared';
import type { CategoryRepository } from '../../domain/repositories/categoryRepository.js';
import type { CreditCardRepository } from '../../domain/repositories/creditCardRepository.js';
import type { ExpenseAdjustmentRepository } from '../../domain/repositories/expenseAdjustmentRepository.js';
import type { FinancialAccountRepository } from '../../domain/repositories/financialAccountRepository.js';
import type { StatementRepository } from '../../domain/repositories/statementRepository.js';
import type { TransactionRepository } from '../../domain/repositories/transactionRepository.js';
import type {
  LedgerQueryPort,
  OwnedMonthlyTransactionInput,
  ReportingTransactionMetadata,
} from '../ports/ledgerQueryPort.js';
import type {
  LedgerAccountBalanceService,
  LedgerStatementReconciler,
} from './ledgerBalanceService.js';

function getMonthDateBounds(year: number, month: number): { startDate: string; endDate: string } {
  const mm = String(month).padStart(2, '0');
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dd = String(lastDay).padStart(2, '0');
  return {
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${dd}`,
  };
}

export class LedgerQueryService implements LedgerQueryPort {
  constructor(
    private readonly accountRepository: FinancialAccountRepository,
    private readonly creditCardRepository: CreditCardRepository,
    private readonly statementRepository: StatementRepository,
    private readonly categoryRepository: CategoryRepository,
    private readonly transactionRepository: TransactionRepository,
    private readonly adjustmentRepository: ExpenseAdjustmentRepository,
    private readonly balanceService: LedgerAccountBalanceService,
    private readonly statementReconciler: LedgerStatementReconciler,
  ) {}

  public async listActiveAccountsWithBalances(
    ownerUserId: string,
  ): Promise<DashboardAccountBalanceDto[]> {
    const [accounts, deltas] = await Promise.all([
      this.accountRepository.findAllByOwner(ownerUserId),
      this.balanceService.getFlowDeltasByAccountId(ownerUserId),
    ]);

    return accounts
      .filter((acc) => acc.archivedAt === null)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((acc) => ({
        id: acc.id,
        name: acc.name,
        type: acc.type,
        bankCode: acc.bankCode,
        initialBalanceCents: acc.initialBalanceCents,
        currentBalanceCents: acc.initialBalanceCents + (deltas.get(acc.id) ?? 0),
        currencyCode: acc.currencyCode,
      }));
  }

  public async listOwnedMonthlyTransactions(
    ownerUserId: string,
    referenceYear: number,
    referenceMonth: number,
  ): Promise<OwnedMonthlyTransactionInput[]> {
    const { startDate, endDate } = getMonthDateBounds(referenceYear, referenceMonth);
    const txs = await this.transactionRepository.findActiveIncomeExpenseByOwnerAndDateRange(
      ownerUserId,
      startDate,
      endDate,
    );
    if (txs.length === 0) return [];

    const adjMap = await this.adjustmentRepository.getTotalsByTransactionIds(
      ownerUserId,
      txs.map((t) => t.id),
    );

    return txs.map((tx) => {
      const adj = adjMap.get(tx.id);
      const totalAdjustmentsCents = (adj?.refundedCents ?? 0) + (adj?.reimbursedCents ?? 0);
      return {
        id: tx.id,
        type: tx.type as 'income' | 'expense',
        categoryId: tx.categoryId,
        amountCents: tx.amountCents,
        totalAdjustmentsCents,
        isShared: tx.isShared(),
      };
    });
  }

  public async findTransactionMetadataByIds(
    transactionIds: readonly string[],
  ): Promise<Map<string, ReportingTransactionMetadata>> {
    if (transactionIds.length === 0) return new Map();
    const txs = await this.transactionRepository.findByIds(transactionIds);
    const map = new Map<string, ReportingTransactionMetadata>();
    for (const tx of txs) {
      if (tx.type !== 'income' && tx.type !== 'expense') continue;
      map.set(tx.id, {
        id: tx.id,
        occurredOn: tx.occurredOn,
        type: tx.type,
        isShared: tx.isShared(),
        cancelledAt: tx.cancelledAt,
      });
    }
    return map;
  }

  public async getCategoryNamesByOwner(ownerUserId: string): Promise<Map<string, string>> {
    const categories = await this.categoryRepository.findAllByOwner(ownerUserId);
    const map = new Map<string, string>();
    for (const cat of categories) {
      map.set(cat.id, cat.name);
    }
    return map;
  }

  public async listDashboardStatementsForMonth(
    ownerUserId: string,
    referenceYear: number,
    referenceMonth: number,
  ): Promise<DashboardStatementSummaryDto[]> {
    const [stmts, cards] = await Promise.all([
      this.statementRepository.findByOwnerAndPeriod(ownerUserId, referenceYear, referenceMonth),
      this.creditCardRepository.findAllByOwner(ownerUserId),
    ]);
    if (stmts.length === 0) return [];

    const cardsById = new Map(cards.map((c) => [c.id, c]));
    const totalsMap = await this.statementReconciler.getStatementTotalsMap(
      ownerUserId,
      stmts.map((s) => s.id),
    );

    const summaries: DashboardStatementSummaryDto[] = [];
    for (const stmt of stmts) {
      const card = cardsById.get(stmt.creditCardId);
      if (!card) continue;
      const totals = totalsMap.get(stmt.id);
      if (!totals) continue;

      if (
        card.archivedAt !== null &&
        totals.totalExpensesCents <= 0 &&
        totals.paidAmountCents <= 0
      ) {
        continue;
      }

      summaries.push({
        statementId: stmt.id,
        creditCardId: card.id,
        creditCardName: card.name,
        creditCardBrand: card.brand,
        referenceYear: stmt.referenceYear,
        referenceMonth: stmt.referenceMonth,
        closingDate: stmt.closingDate,
        dueDate: stmt.dueDate,
        status: totals.status,
        totalExpensesCents: totals.totalExpensesCents,
        refundCreditsCents: totals.refundCreditsCents,
        paidAmountCents: totals.paidAmountCents,
        remainingBalanceCents: totals.remainingBalanceCents,
      });
    }

    summaries.sort((a, b) => {
      const dueCmp = a.dueDate.localeCompare(b.dueDate);
      if (dueCmp !== 0) return dueCmp;
      return a.creditCardName.localeCompare(b.creditCardName);
    });

    return summaries;
  }
}
