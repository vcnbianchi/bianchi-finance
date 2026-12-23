import { describe, expect, it } from 'vitest';
import {
  clampDayToMonth,
  getTodayIsoBrt,
  isValidIsoCalendarDate,
  resolveInstallmentSchedule,
  resolveStatementCycleForDate,
} from './statementCycle.js';

describe('statementCycle', () => {
  it('computes today ISO date in America/Sao_Paulo rather than UTC', () => {
    // 2026-03-11 01:30 UTC is still 2026-03-10 22:30 in Brazil (UTC-3)
    expect(getTodayIsoBrt(new Date('2026-03-11T01:30:00.000Z'))).toBe('2026-03-10');
    expect(isValidIsoCalendarDate('2026-02-28')).toBe(true);
    expect(isValidIsoCalendarDate('2026-02-29')).toBe(false);
  });

  it('clamps closing day 31 to February 28 or 29 in leap years', () => {
    expect(clampDayToMonth(2025, 2, 31)).toBe('2025-02-28');
    expect(clampDayToMonth(2024, 2, 31)).toBe('2024-02-29');
    expect(clampDayToMonth(2026, 4, 31)).toBe('2026-04-30');
  });

  it('places purchase on or before closingDay into current closing cycle', () => {
    // Card closes day 25, due day 5 of next month
    const cycle = resolveStatementCycleForDate('2026-03-25', 25, 5);
    expect(cycle).toEqual({
      referenceYear: 2026,
      referenceMonth: 4,
      closingDate: '2026-03-25',
      dueDate: '2026-04-05',
    });
  });

  it('moves purchase after closingDay to next closing cycle and handles year rollover', () => {
    // Purchase on Dec 26 with closingDay 25 and dueDay 5 -> closes Jan 25, due Feb 5
    const cycle = resolveStatementCycleForDate('2026-12-26', 25, 5);
    expect(cycle).toEqual({
      referenceYear: 2027,
      referenceMonth: 2,
      closingDate: '2027-01-25',
      dueDate: '2027-02-05',
    });
  });

  it('keeps dueDate in same month when dueDay >= closingDay', () => {
    const cycle = resolveStatementCycleForDate('2026-05-03', 5, 15);
    expect(cycle).toEqual({
      referenceYear: 2026,
      referenceMonth: 5,
      closingDate: '2026-05-05',
      dueDate: '2026-05-15',
    });
  });

  it('generates consecutive monthly installment schedules across year rollover and month-end clamping', () => {
    // Purchase on Nov 26 after closingDay 25, dueDay 5 -> statements Jan, Feb, Mar, Apr 2027
    const rollover = resolveInstallmentSchedule('2026-11-26', 25, 5, 4);
    expect(
      rollover.map((e) => ({
        n: e.installmentNumber,
        occurredOn: e.occurredOn,
        ref: `${e.statementCycle.referenceYear}-${String(e.statementCycle.referenceMonth).padStart(2, '0')}`,
      })),
    ).toEqual([
      { n: 1, occurredOn: '2026-11-26', ref: '2027-01' },
      { n: 2, occurredOn: '2026-12-26', ref: '2027-02' },
      { n: 3, occurredOn: '2027-01-26', ref: '2027-03' },
      { n: 4, occurredOn: '2027-02-26', ref: '2027-04' },
    ]);

    // Purchase on Jan 31 with closingDay 10, dueDay 20 -> clamps Feb to 28 and consecutive statements Feb, Mar, Apr
    const clamped = resolveInstallmentSchedule('2026-01-31', 10, 20, 3);
    expect(clamped.map((e) => e.occurredOn)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
    expect(clamped.map((e) => e.statementCycle.referenceMonth)).toEqual([2, 3, 4]);
  });
});
