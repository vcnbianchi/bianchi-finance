import { describe, expect, it } from 'vitest';
import {
  aggregateMonthlyDashboardMetrics,
  computeGuestEffectiveAmountCents,
  computeOwnerEffectiveAmountCents,
} from './domain/services/effectiveAmountCalculator.js';

describe('Reporting Domain — Effective Amount Calculator (ADR-0006)', () => {
  it('computes private and shared owner/guest effective amounts identically to legacy v_effective_personal_transactions', () => {
    // Private expense R$ 200 with R$ 50 adjustment -> R$ 150
    expect(
      computeOwnerEffectiveAmountCents({
        type: 'expense',
        amountCents: 20000,
        totalAdjustmentsCents: 5000,
        isShared: false,
        nonOwnerNetConfirmedSharesCents: 0,
      }),
    ).toBe(15000);

    // Shared expense R$ 300 with R$ 30 proportional refund and R$ 90 non-owner net confirmed share -> R$ 180
    expect(
      computeOwnerEffectiveAmountCents({
        type: 'expense',
        amountCents: 30000,
        totalAdjustmentsCents: 3000,
        isShared: true,
        nonOwnerNetConfirmedSharesCents: 9000,
      }),
    ).toBe(18000);

    // Guest confirmed share R$ 100 with R$ 10 proportional refund -> R$ 90
    expect(
      computeGuestEffectiveAmountCents({
        type: 'expense',
        confirmedShareAmountCents: 10000,
        refundedShareAmountCents: 1000,
      }),
    ).toBe(9000);

    // Shared income R$ 200 with R$ 60 guest confirmed share -> Owner R$ 140, Guest R$ 60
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
