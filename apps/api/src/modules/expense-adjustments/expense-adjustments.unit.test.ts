import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../shared/domain/errors/domainError.js';
import { ExpenseAdjustment } from './index.js';

describe('ExpenseAdjustments Module — Pure DDD Domain (unit)', () => {
  it('enforces entity invariants on ExpenseAdjustment', () => {
    const now = new Date('2026-06-01T12:00:00Z');
    expect(() =>
      ExpenseAdjustment.create({
        ownerUserId: 'u1',
        originalTransactionId: 't1',
        kind: 'reimbursement',
        description: 'Plano de saúde',
        amountCents: 5000,
        occurredOn: '2026-06-02',
        financialAccountId: null,
        creditCardId: 'c1',
        statementId: 's1',
        now,
      }),
    ).toThrow(ValidationError);
  });
});
