import type { StatementStatus } from '@bianchi-finance/shared';
import { Statement } from '../../domain/entities/statement.js';
import type { StatementRecord } from '../schema.js';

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
