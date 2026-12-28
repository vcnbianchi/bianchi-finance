import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../shared/domain/errors/domainError.js';
import { CreditCard } from './domain/entities/creditCard.js';
import { ExpenseAdjustment } from './domain/entities/expenseAdjustment.js';
import { InstallmentPurchase } from './domain/entities/installmentPurchase.js';
import {
  computeStatementTotals,
  resolveInstallmentSchedule,
  resolveStatementCycleForDate,
} from './domain/services/statementCycle.js';
import { mergePatchTransactionLinks } from './domain/services/transactionLinkPolicy.js';

describe('Ledger Module — Pure Domain Services & Entities (unit)', () => {
  it('resolves credit card statement cycles including month-end clamping and cross-month due dates', () => {
    expect(resolveStatementCycleForDate('2026-01-10', 10, 20)).toEqual({
      referenceYear: 2026,
      referenceMonth: 1,
      closingDate: '2026-01-10',
      dueDate: '2026-01-20',
    });

    expect(resolveStatementCycleForDate('2026-01-11', 10, 20)).toEqual({
      referenceYear: 2026,
      referenceMonth: 2,
      closingDate: '2026-02-10',
      dueDate: '2026-02-20',
    });

    // Closing day 31 clamps to Feb 28 in non-leap year 2026; due day 5 rolls to March.
    expect(resolveStatementCycleForDate('2026-02-15', 31, 5)).toEqual({
      referenceYear: 2026,
      referenceMonth: 3,
      closingDate: '2026-02-28',
      dueDate: '2026-03-05',
    });
  });

  it('generates N consecutive monthly installment cycles with date clamping', () => {
    const schedule = resolveInstallmentSchedule('2026-01-31', 10, 20, 3);
    expect(schedule).toHaveLength(3);
    expect(schedule.map((s) => s.occurredOn)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(schedule.map((s) => `${s.statementCycle.referenceYear}-${s.statementCycle.referenceMonth}`)).toEqual([
      '2026-2',
      '2026-3',
      '2026-4',
    ]);
  });

  it('computes Statement totals & status in TypeScript without SQL views (ADR-0006)', () => {
    expect(
      computeStatementTotals({
        closingDate: '2026-06-10',
        todayIsoBrt: '2026-06-05',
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
        todayIsoBrt: '2026-06-15',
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
        todayIsoBrt: '2026-06-05',
        totalExpensesCents: 20000,
        refundCreditsCents: 5000,
        paidAmountCents: 15000,
      }).status,
    ).toBe('paid');
  });

  it('enforces entity invariants on CreditCard, InstallmentPurchase, and ExpenseAdjustment', () => {
    const now = new Date('2026-06-01T12:00:00Z');
    expect(() =>
      CreditCard.create({
        ownerUserId: 'u1',
        name: 'Card',
        brand: 'visa',
        closingDay: 32,
        dueDay: 10,
        now,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      InstallmentPurchase.create({
        ownerUserId: 'u1',
        creditCardId: 'c1',
        categoryId: null,
        description: 'Notebook',
        totalAmountCents: 2,
        totalInstallments: 3,
        purchaseDate: '2026-06-01',
        now,
      }),
    ).toThrow(ValidationError);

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

    // Editing only description keeps existing statementId untouched
    expect(mergePatchTransactionLinks(existing, {})).toEqual({
      financialAccountId: null,
      destinationFinancialAccountId: null,
      creditCardId: 'card-1',
      statementId: 'stmt-1',
      categoryId: 'cat-1',
    });

    // Changing occurredOn clears statementId so cycle recalculates
    expect(mergePatchTransactionLinks(existing, { occurredOn: '2026-06-20' }).statementId).toBeNull();

    // Switching to bank account clears card & statement
    expect(mergePatchTransactionLinks(existing, { financialAccountId: 'acc-1' })).toEqual({
      financialAccountId: 'acc-1',
      destinationFinancialAccountId: null,
      creditCardId: null,
      statementId: null,
      categoryId: 'cat-1',
    });
  });
});
