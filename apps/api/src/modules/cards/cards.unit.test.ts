import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../shared/domain/errors/domainError.js';
import { BillingCycle, CreditCard, resolveInstallmentSchedule, resolveStatementCycleForDate } from './index.js';

describe('Cards Module — Pure DDD Domain (unit)', () => {
  it('resolves credit card statement cycles via BillingCycle VO including month-end clamping and cross-month due dates', () => {
    const cycle = BillingCycle.create(10, 20);
    expect(cycle.resolveCycleForDate('2026-01-10')).toEqual({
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

  it('enforces entity invariants on CreditCard', () => {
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
  });
});
