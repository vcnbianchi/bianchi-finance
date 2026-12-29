import type { AccountBalanceFlowProvider } from '../../../accounts/index.js';
import type { StatementFlowDelta, StatementFlowProvider } from '../../../statements/index.js';
import type {
  TransactionAdjustmentQueryProvider,
  TransactionAdjustmentTotals,
  TransactionPort,
} from '../../../transactions/index.js';
import type { ExpenseAdjustmentRepository } from '../../domain/repositories/expenseAdjustmentRepository.js';

export class ExpenseAdjustmentAccountFlowAdapter implements AccountBalanceFlowProvider {
  constructor(
    private readonly adjustmentRepository: ExpenseAdjustmentRepository,
    private readonly transactionPort: TransactionPort,
  ) {}

  public async getAccountFlowDeltas(
    ownerUserId: string,
    accountId?: string,
  ): Promise<Map<string, number>> {
    const entries = await this.adjustmentRepository.findAccountEntriesByOwner(
      ownerUserId,
      accountId,
    );
    if (entries.length === 0) return new Map();

    const txMap = await this.transactionPort.findByIds(
      entries.map((e) => e.originalTransactionId),
    );
    const deltas = new Map<string, number>();
    for (const entry of entries) {
      const tx = txMap.get(entry.originalTransactionId);
      if (!tx || tx.cancelledAt !== null) continue;
      deltas.set(
        entry.financialAccountId,
        (deltas.get(entry.financialAccountId) ?? 0) + entry.amountCents,
      );
    }
    return deltas;
  }
}

export class ExpenseAdjustmentStatementFlowAdapter implements StatementFlowProvider {
  constructor(
    private readonly adjustmentRepository: ExpenseAdjustmentRepository,
    private readonly transactionPort: TransactionPort,
  ) {}

  public async getStatementFlows(
    ownerUserId: string,
    statementIds: readonly string[],
  ): Promise<Map<string, StatementFlowDelta>> {
    const entries = await this.adjustmentRepository.findStatementRefundEntries(
      ownerUserId,
      statementIds,
    );
    if (entries.length === 0) return new Map();

    const txMap = await this.transactionPort.findByIds(
      entries.map((e) => e.originalTransactionId),
    );
    const flows = new Map<string, StatementFlowDelta>();
    for (const entry of entries) {
      const tx = txMap.get(entry.originalTransactionId);
      if (!tx || tx.cancelledAt !== null) continue;
      const prev = flows.get(entry.statementId)?.refundCreditsCents ?? 0;
      flows.set(entry.statementId, { refundCreditsCents: prev + entry.amountCents });
    }
    return flows;
  }
}

export class ExpenseAdjustmentTransactionQueryAdapter
  implements TransactionAdjustmentQueryProvider
{
  constructor(private readonly adjustmentRepository: ExpenseAdjustmentRepository) {}

  public async getTotalsByTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<Map<string, TransactionAdjustmentTotals>> {
    return this.adjustmentRepository.getTotalsByTransactionIds(ownerUserId, transactionIds);
  }

  public async getTotalsByTransactionId(
    transactionId: string,
  ): Promise<TransactionAdjustmentTotals> {
    return this.adjustmentRepository.getTotalsByTransactionId(transactionId);
  }

  public async findStatementIdsByTransactionIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<string[]> {
    return this.adjustmentRepository.findStatementIdsByTransactionIds(ownerUserId, transactionIds);
  }

  public async findStatementIdsByTransactionId(transactionId: string): Promise<string[]> {
    return this.adjustmentRepository.findStatementIdsByTransactionId(transactionId);
  }
}
