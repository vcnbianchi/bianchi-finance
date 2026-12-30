import { describe, expect, it } from 'vitest';
import { computeStatementTotals } from './index.js';

describe('Statements Module — Pure DDD Domain (unit)', () => {
  it('computes Statement totals & status in TypeScript without SQL views (ADR-0006)', () => {
    expect(
      computeStatementTotals({
        closingDate: '2026-06-10',
        todayIsoDate: '2026-06-05',
        totalExpensesCents: 20000,
        refundCreditsCents: 0,
        paidAmountCents: 5000,
      }),
    ).toEqual({
      totalExpensesCents: 20000,
      refundCreditsCents: 0,
      paidAmountCents: 5000,
      remainingBalanceCents: 15000,
      status: 'open',
    });

    expect(
      computeStatementTotals({
        closingDate: '2026-06-10',
        todayIsoDate: '2026-06-15',
        totalExpensesCents: 20000,
        refundCreditsCents: 5000,
        paidAmountCents: 10000,
      }),
    ).toEqual({
      totalExpensesCents: 20000,
      refundCreditsCents: 5000,
      paidAmountCents: 10000,
      remainingBalanceCents: 5000,
      status: 'closed',
    });

    expect(
      computeStatementTotals({
        closingDate: '2026-06-10',
        todayIsoDate: '2026-06-05',
        totalExpensesCents: 20000,
        refundCreditsCents: 5000,
        paidAmountCents: 15000,
      }).status,
    ).toBe('paid');
  });
});
