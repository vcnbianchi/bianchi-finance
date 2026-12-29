import { describe, expect, it } from 'vitest';
import { mergePatchTransactionLinks } from './index.js';

describe('Transactions Module — Pure DDD Domain (unit)', () => {
  it('merges PATCH transaction links preserving statement unless funding source or date changed', () => {
    const existing = {
      type: 'expense' as const,
      occurredOn: '2026-06-05',
      financialAccountId: null,
      destinationFinancialAccountId: null,
      creditCardId: 'card-1',
      statementId: 'stmt-1',
      categoryId: 'cat-1',
    };

    expect(mergePatchTransactionLinks(existing, {})).toEqual({
      financialAccountId: null,
      destinationFinancialAccountId: null,
      creditCardId: 'card-1',
      statementId: 'stmt-1',
      categoryId: 'cat-1',
    });

    expect(
      mergePatchTransactionLinks(existing, { occurredOn: '2026-06-20' }).statementId,
    ).toBeNull();

    expect(mergePatchTransactionLinks(existing, { financialAccountId: 'acc-1' })).toEqual({
      financialAccountId: 'acc-1',
      destinationFinancialAccountId: null,
      creditCardId: null,
      statementId: null,
      categoryId: 'cat-1',
    });
  });
});
