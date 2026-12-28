import type { StatementStatus } from '@bianchi-finance/shared';
import type { Statement } from '../entities/statement.js';
import type { StatementCycleInfo } from '../services/statementCycle.js';

export interface StatementRawTotals {
  statementId: string;
  closingDate: string;
  storedStatus: StatementStatus;
  totalExpensesCents: number;
  refundCreditsCents: number;
  paidAmountCents: number;
}

export interface StatementRepository {
  findByIdAndOwner(id: string, ownerUserId: string): Promise<Statement | null>;
  findByCardAndOwner(creditCardId: string, ownerUserId: string): Promise<Statement[]>;
  findByOwnerAndPeriod(
    ownerUserId: string,
    referenceYear: number,
    referenceMonth: number,
  ): Promise<Statement[]>;
  findByIdsAndOwner(ids: readonly string[], ownerUserId: string): Promise<Statement[]>;
  ensureForCycles(
    creditCardId: string,
    ownerUserId: string,
    cycles: readonly StatementCycleInfo[],
  ): Promise<Statement[]>;
  getRawTotalsByIds(
    ownerUserId: string,
    statementIds?: readonly string[],
  ): Promise<Map<string, StatementRawTotals>>;
  updateStatusBulk(
    ownerUserId: string,
    statementIds: readonly string[],
    status: StatementStatus,
  ): Promise<void>;
  deleteAllByOwner(ownerUserId: string): Promise<void>;
}
