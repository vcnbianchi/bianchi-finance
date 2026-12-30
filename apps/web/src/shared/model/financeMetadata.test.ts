import type { StatementDto } from '@bianchi-finance/shared';
import { describe, expect, it } from 'vitest';
import { selectCurrentOpenStatement } from './financeMetadata.js';

function makeStmt(
  id: string,
  referenceYear: number,
  referenceMonth: number,
  status: StatementDto['status'],
): StatementDto {
  return {
    id,
    creditCardId: 'card-1',
    referenceYear,
    referenceMonth,
    closingDate: `${referenceYear}-${String(referenceMonth).padStart(2, '0')}-10`,
    dueDate: `${referenceYear}-${String(referenceMonth).padStart(2, '0')}-20`,
    status,
    currencyCode: 'BRL',
    totalExpensesCents: 0,
    paidAmountCents: 0,
    remainingBalanceCents: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('selectCurrentOpenStatement', () => {
  it('picks the earliest open statement even when API returns statements sorted descending', () => {
    const statements = [
      makeStmt('stmt-2027-02', 2027, 2, 'open'),
      makeStmt('stmt-2027-01', 2027, 1, 'open'),
      makeStmt('stmt-2026-12', 2026, 12, 'open'),
      makeStmt('stmt-2026-11', 2026, 11, 'closed'),
    ];

    expect(selectCurrentOpenStatement(statements)?.id).toBe('stmt-2026-12');
  });

  it('falls back to the most recent statement when none are open', () => {
    const statements = [makeStmt('stmt-2026-11', 2026, 11, 'closed'), makeStmt('stmt-2026-12', 2026, 12, 'paid')];

    expect(selectCurrentOpenStatement(statements)?.id).toBe('stmt-2026-12');
    expect(selectCurrentOpenStatement([])).toBeNull();
  });
});
