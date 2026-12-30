import { safeAddCents, type DashboardStatementSummaryDto, type StatementStatus } from '@bianchi-finance/shared';
import type { StatementCycleInfo } from '../../../cards/index.js';

export interface StatementFlowDelta {
  expensesCents?: number;
  refundCreditsCents?: number;
  paidAmountCents?: number;
}

export interface AggregatedStatementFlow {
  totalExpensesCents: number;
  refundCreditsCents: number;
  paidAmountCents: number;
}

/**
 * Outgoing port implemented by `transactions` (expenses + payments) and
 * `expense-adjustments` (refund credits) so Statements stays decoupled (DAG Level 1, ADR-0007).
 */
export interface StatementFlowProvider {
  getStatementFlows(ownerUserId: string, statementIds: readonly string[]): Promise<Map<string, StatementFlowDelta>>;
}

export class StatementFlowRegistry {
  private readonly providers: StatementFlowProvider[] = [];

  public register(provider: StatementFlowProvider): void {
    if (!this.providers.includes(provider)) {
      this.providers.push(provider);
    }
  }

  public async getAggregatedFlows(
    ownerUserId: string,
    statementIds: readonly string[],
  ): Promise<Map<string, AggregatedStatementFlow>> {
    const merged = new Map<string, AggregatedStatementFlow>();
    if (statementIds.length === 0) return merged;

    const partials = await Promise.all(
      this.providers.map((provider) => provider.getStatementFlows(ownerUserId, statementIds)),
    );

    for (const partial of partials) {
      for (const [id, delta] of partial.entries()) {
        const prev = merged.get(id) ?? {
          totalExpensesCents: 0,
          refundCreditsCents: 0,
          paidAmountCents: 0,
        };
        merged.set(id, {
          totalExpensesCents: safeAddCents(prev.totalExpensesCents, delta.expensesCents ?? 0),
          refundCreditsCents: safeAddCents(prev.refundCreditsCents, delta.refundCreditsCents ?? 0),
          paidAmountCents: safeAddCents(prev.paidAmountCents, delta.paidAmountCents ?? 0),
        });
      }
    }

    return merged;
  }
}

export interface StatementSummary {
  id: string;
  creditCardId: string;
  ownerUserId: string;
  referenceYear: number;
  referenceMonth: number;
  closingDate: string;
  dueDate: string;
  status: StatementStatus;
}

export interface StatementPort {
  assertOwned(statementId: string, ownerUserId: string): Promise<StatementSummary>;
  findByIdsAndOwner(ids: readonly string[], ownerUserId: string): Promise<StatementSummary[]>;
  findCreditCardIdsByStatementIds(statementIds: readonly string[]): Promise<Map<string, string>>;
  findStatementIdsByCardAndOwner(creditCardId: string, ownerUserId: string): Promise<string[]>;
  ensureForCycles(
    creditCardId: string,
    ownerUserId: string,
    cycles: readonly StatementCycleInfo[],
  ): Promise<StatementSummary[]>;
  reconcileStatuses(
    statementIds: readonly string[],
    ownerUserId: string,
    referenceTimeZone?: string,
  ): Promise<Map<string, StatementStatus>>;
  listDashboardStatementsForMonth(
    ownerUserId: string,
    referenceYear: number,
    referenceMonth: number,
    referenceTimeZone?: string,
  ): Promise<DashboardStatementSummaryDto[]>;
}
