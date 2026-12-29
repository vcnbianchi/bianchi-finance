import { describe, expect, it } from 'vitest';
import {
  aggregateMonthlyDashboardMetrics,
  computeGuestEffectiveAmountCents,
  computeOwnerEffectiveAmountCents,
} from './domain/services/effectiveAmountCalculator.js';

describe('Dashboard BFF — Effective Amount Calculator (ADR-0006 / ADR-0007)', () => {
  it('computes private and shared owner/guest effective amounts identically to legacy v_effective_personal_transactions', () => {
    expect(
      computeOwnerEffectiveAmountCents({
        type: 'expense',
        amountCents: 20000,
        totalAdjustmentsCents: 5000,
        isShared: false,
        nonOwnerNetConfirmedSharesCents: 0,
      }),
    ).toBe(15000);

    expect(
      computeOwnerEffectiveAmountCents({
        type: 'expense',
        amountCents: 30000,
        totalAdjustmentsCents: 3000,
        isShared: true,
        nonOwnerNetConfirmedSharesCents: 9000,
      }),
    ).toBe(18000);

    expect(
      computeGuestEffectiveAmountCents({
        type: 'expense',
        confirmedShareAmountCents: 10000,
        refundedShareAmountCents: 1000,
      }),
    ).toBe(9000);

    expect(
      computeOwnerEffectiveAmountCents({
        type: 'income',
        amountCents: 20000,
        totalAdjustmentsCents: 0,
        isShared: true,
        nonOwnerNetConfirmedSharesCents: 6000,
      }),
    ).toBe(14000);
    expect(
      computeGuestEffectiveAmountCents({
        type: 'income',
        confirmedShareAmountCents: 6000,
        refundedShareAmountCents: 0,
      }),
    ).toBe(6000);
  });

  it('aggregates monthly cashflow summary and expenses by category excluding zero effective amounts', () => {
    const categories = new Map<string, string>([
      ['cat-food', 'Alimentação'],
      ['cat-leisure', 'Lazer'],
    ]);

    const { monthlySummary, expensesByCategory } = aggregateMonthlyDashboardMetrics(
      [
        { type: 'income', categoryId: null, effectiveAmountCents: 500000 },
        { type: 'expense', categoryId: 'cat-food', effectiveAmountCents: 35000 },
        { type: 'expense', categoryId: 'cat-food', effectiveAmountCents: 15000 },
        { type: 'expense', categoryId: null, effectiveAmountCents: 8000 },
        { type: 'expense', categoryId: 'cat-leisure', effectiveAmountCents: 0 },
      ],
      categories,
    );

    expect(monthlySummary).toEqual({
      totalIncomeCents: 500000,
      totalExpenseCents: 58000,
      netBalanceCents: 442000,
    });
    expect(expensesByCategory).toEqual([
      {
        categoryId: 'cat-food',
        categoryName: 'Alimentação',
        totalExpenseCents: 50000,
        transactionCount: 2,
      },
      {
        categoryId: null,
        categoryName: 'Sem categoria',
        totalExpenseCents: 8000,
        transactionCount: 1,
      },
    ]);
  });
});
