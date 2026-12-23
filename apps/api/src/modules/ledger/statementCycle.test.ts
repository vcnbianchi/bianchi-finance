import { describe, expect, it } from 'vitest';
import {
  clampDayToMonth,
  getTodayIsoBrt,
  isValidIsoCalendarDate,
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
});
