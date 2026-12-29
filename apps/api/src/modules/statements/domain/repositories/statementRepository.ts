import type { StatementStatus } from '@bianchi-finance/shared';
import type { StatementCycleInfo } from '../../../cards/index.js';
import type { Statement } from '../entities/statement.js';

export interface StatementRepository {
  findByIdAndOwner(id: string, ownerUserId: string): Promise<Statement | null>;
  findByCardAndOwner(creditCardId: string, ownerUserId: string): Promise<Statement[]>;
  findByOwnerAndPeriod(
    ownerUserId: string,
    referenceYear: number,
    referenceMonth: number,
  ): Promise<Statement[]>;
  findByIdsAndOwner(ids: readonly string[], ownerUserId: string): Promise<Statement[]>;
  findByIds(ids: readonly string[]): Promise<Statement[]>;
  ensureForCycles(
    creditCardId: string,
    ownerUserId: string,
    cycles: readonly StatementCycleInfo[],
  ): Promise<Statement[]>;
  updateStatusBulk(
    ownerUserId: string,
    statementIds: readonly string[],
    status: StatementStatus,
  ): Promise<void>;
  deleteAllByOwner(ownerUserId: string): Promise<void>;
}
