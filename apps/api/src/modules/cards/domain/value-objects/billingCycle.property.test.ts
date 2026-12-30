import { isValidIsoCalendarDate, shiftYearMonth } from '@bianchi-finance/shared';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BillingCycle } from './billingCycle.js';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

const validIsoDateArb = fc
  .tuple(fc.integer({ min: 2000, max: 2089 }), fc.integer({ min: 1, max: 12 }))
  .chain(([year, month]) => {
    const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return fc.integer({ min: 1, max: maxDay }).map((day) => `${year}-${pad2(month)}-${pad2(day)}`);
  });

const cardDayArb = fc.integer({ min: 1, max: 31 });

describe('BillingCycle invariants (property-based)', () => {
  it('resolveCycleForDate always produces valid ISO dates with purchaseDate <= closingDate <= dueDate and consistent reference period', () => {
    fc.assert(
      fc.property(validIsoDateArb, cardDayArb, cardDayArb, (purchaseDate, closingDay, dueDay) => {
        const cycle = BillingCycle.create(closingDay, dueDay);
        const info = cycle.resolveCycleForDate(purchaseDate);

        expect(isValidIsoCalendarDate(info.closingDate)).toBe(true);
        expect(isValidIsoCalendarDate(info.dueDate)).toBe(true);
        expect(purchaseDate <= info.closingDate).toBe(true);
        expect(info.closingDate <= info.dueDate).toBe(true);

        const [dueYear, dueMonth] = info.dueDate.split('-').map(Number) as [number, number];
        expect(info.referenceYear).toBe(dueYear);
        expect(info.referenceMonth).toBe(dueMonth);
      }),
      { numRuns: 400 },
    );
  });

  it('resolveInstallmentSchedule always yields N consecutive monthly cycles with valid clamped dates', () => {
    fc.assert(
      fc.property(
        validIsoDateArb,
        cardDayArb,
        cardDayArb,
        fc.integer({ min: 2, max: 48 }),
        (purchaseDate, closingDay, dueDay, totalInstallments) => {
          const cycle = BillingCycle.create(closingDay, dueDay);
          const schedule = cycle.resolveInstallmentSchedule(purchaseDate, totalInstallments);

          expect(schedule).toHaveLength(totalInstallments);
          expect(schedule[0]!.occurredOn).toBe(purchaseDate);
          expect(schedule[0]!.statementCycle).toEqual(cycle.resolveCycleForDate(purchaseDate));

          for (let i = 0; i < schedule.length; i += 1) {
            const entry = schedule[i]!;
            expect(entry.installmentNumber).toBe(i + 1);
            expect(isValidIsoCalendarDate(entry.occurredOn)).toBe(true);
            expect(isValidIsoCalendarDate(entry.statementCycle.closingDate)).toBe(true);
            expect(isValidIsoCalendarDate(entry.statementCycle.dueDate)).toBe(true);
            expect(entry.statementCycle.closingDate <= entry.statementCycle.dueDate).toBe(true);

            if (i > 0) {
              const prev = schedule[i - 1]!;
              const expectedPeriod = shiftYearMonth(
                { year: prev.statementCycle.referenceYear, month: prev.statementCycle.referenceMonth },
                1,
              );
              expect(entry.statementCycle.referenceYear).toBe(expectedPeriod.year);
              expect(entry.statementCycle.referenceMonth).toBe(expectedPeriod.month);
              expect(entry.occurredOn > prev.occurredOn).toBe(true);
            }
          }
        },
      ),
      { numRuns: 250 },
    );
  });
});
