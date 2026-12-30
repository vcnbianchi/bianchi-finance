import {
  safeAddCents,
  safeSubtractCents,
  type DashboardCategoryExpenseDto,
  type DashboardMonthlySummaryDto,
} from '@bianchi-finance/shared';

export interface OwnerEffectiveAmountInput {
  type: 'income' | 'expense';
  amountCents: number;
  totalAdjustmentsCents: number;
  isShared: boolean;
  nonOwnerNetConfirmedSharesCents: number;
}

export interface GuestEffectiveAmountInput {
  type: 'income' | 'expense';
  confirmedShareAmountCents: number;
  refundedShareAmountCents: number;
}

export interface EffectivePersonalEntry {
  type: 'income' | 'expense';
  categoryId: string | null;
  effectiveAmountCents: number;
}

/**
 * Single TypeScript source of truth for Effective Amount (docs/GLOSSARY.md, ADR-0006 & ADR-0007),
 * replacing legacy PostgreSQL VIEW `v_effective_personal_transactions`.
 */
export function computeOwnerEffectiveAmountCents(input: OwnerEffectiveAmountInput): number {
  if (!input.isShared) {
    return input.type === 'expense'
      ? Math.max(0, safeSubtractCents(input.amountCents, input.totalAdjustmentsCents))
      : input.amountCents;
  }

  if (input.type === 'expense') {
    const deducted = safeAddCents(input.totalAdjustmentsCents, input.nonOwnerNetConfirmedSharesCents);
    return Math.max(0, safeSubtractCents(input.amountCents, deducted));
  }

  return Math.max(0, safeSubtractCents(input.amountCents, input.nonOwnerNetConfirmedSharesCents));
}

export function computeGuestEffectiveAmountCents(input: GuestEffectiveAmountInput): number {
  if (input.type === 'expense') {
    return Math.max(0, safeSubtractCents(input.confirmedShareAmountCents, input.refundedShareAmountCents));
  }
  return Math.max(0, input.confirmedShareAmountCents);
}

/**
 * Aggregates Monthly Cashflow Summary and Monthly Expenses by Category from Effective Personal Entries,
 * replacing legacy PostgreSQL VIEWs `v_monthly_cashflow_summary` and `v_monthly_expenses_by_category` (ADR-0006).
 */
export function aggregateMonthlyDashboardMetrics(
  entries: readonly EffectivePersonalEntry[],
  categoryNamesById: ReadonlyMap<string, string>,
): {
  monthlySummary: DashboardMonthlySummaryDto;
  expensesByCategory: DashboardCategoryExpenseDto[];
} {
  let totalIncomeCents = 0;
  let totalExpenseCents = 0;

  const categoryGroups = new Map<
    string,
    {
      categoryId: string | null;
      categoryName: string;
      totalExpenseCents: number;
      transactionCount: number;
    }
  >();

  for (const entry of entries) {
    if (entry.type === 'income') {
      totalIncomeCents = safeAddCents(totalIncomeCents, entry.effectiveAmountCents);
      continue;
    }

    totalExpenseCents = safeAddCents(totalExpenseCents, entry.effectiveAmountCents);
    if (entry.effectiveAmountCents <= 0) {
      continue;
    }

    const categoryName = entry.categoryId
      ? (categoryNamesById.get(entry.categoryId) ?? 'Sem categoria')
      : 'Sem categoria';
    const key = entry.categoryId ?? '__uncategorized__';
    const existing = categoryGroups.get(key);
    if (existing) {
      existing.totalExpenseCents = safeAddCents(existing.totalExpenseCents, entry.effectiveAmountCents);
      existing.transactionCount += 1;
    } else {
      categoryGroups.set(key, {
        categoryId: entry.categoryId,
        categoryName,
        totalExpenseCents: entry.effectiveAmountCents,
        transactionCount: 1,
      });
    }
  }

  const expensesByCategory = Array.from(categoryGroups.values()).sort((a, b) => {
    const amountCmp = b.totalExpenseCents - a.totalExpenseCents;
    if (amountCmp !== 0) return amountCmp;
    return a.categoryName.localeCompare(b.categoryName);
  });

  return {
    monthlySummary: {
      totalIncomeCents,
      totalExpenseCents,
      netBalanceCents: safeSubtractCents(totalIncomeCents, totalExpenseCents),
    },
    expensesByCategory,
  };
}
