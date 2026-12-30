import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isValidIsoCalendarDate } from './common.js';
import {
  formatCentsBrl,
  formatCentsForInput,
  formatIsoDateBr,
  maskBrlCurrencyInput,
  parseBrlInputToCents,
  parsePercentToBps,
  shiftYearMonth,
} from './formatting.js';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

describe('money formatting, parsing, and calendar invariants (property-based)', () => {
  it('round-trips integer cents through formatCentsForInput -> parseBrlInputToCents without float drift', () => {
    fc.assert(
      fc.property(fc.integer({ min: -100_000_000_000, max: 100_000_000_000 }), (cents) => {
        const formatted = formatCentsForInput(cents);
        expect(parseBrlInputToCents(formatted)).toBe(cents);
      }),
      { numRuns: 300 },
    );
  });

  it('round-trips integer cents through formatCentsBrl -> parseBrlInputToCents cleanly', () => {
    fc.assert(
      fc.property(fc.integer({ min: -10_000_000_000, max: 10_000_000_000 }), (cents) => {
        const formatted = formatCentsBrl(cents);
        expect(parseBrlInputToCents(formatted)).toBe(cents);
      }),
      { numRuns: 300 },
    );
  });

  it('maskBrlCurrencyInput preserves exact digits and sign for any integer cent amount', () => {
    fc.assert(
      fc.property(fc.integer({ min: -10_000_000_000, max: 10_000_000_000 }), (cents) => {
        const raw = cents < 0 ? `-${Math.abs(cents)}` : String(cents);
        const masked = maskBrlCurrencyInput(raw);
        expect(masked.cents).toBe(cents);
        expect(parseBrlInputToCents(masked.formatted)).toBe(cents);
      }),
      { numRuns: 250 },
    );
  });

  it('parsePercentToBps round-trips every valid basis-point value (1..9999)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 9_999 }), (bps) => {
        const ptBr = `${(bps / 100).toFixed(2).replace('.', ',')}%`;
        const dot = (bps / 100).toFixed(2);
        expect(parsePercentToBps(ptBr)).toBe(bps);
        expect(parsePercentToBps(dot)).toBe(bps);
      }),
      { numRuns: 300 },
    );
  });

  it('shiftYearMonth is an exact group action (reversible, additive, month always 1..12)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2000, max: 2100 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: -240, max: 240 }),
        fc.integer({ min: -240, max: 240 }),
        (year, month, delta1, delta2) => {
          const origin = { year, month };
          const shifted = shiftYearMonth(origin, delta1);

          expect(shifted.month).toBeGreaterThanOrEqual(1);
          expect(shifted.month).toBeLessThanOrEqual(12);
          expect(shiftYearMonth(shifted, -delta1)).toEqual(origin);
          expect(shiftYearMonth(shifted, delta2)).toEqual(shiftYearMonth(origin, delta1 + delta2));
        },
      ),
      { numRuns: 300 },
    );
  });

  it('isValidIsoCalendarDate and formatIsoDateBr stay consistent across valid and invalid calendar dates', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2000, max: 2100 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 31 }),
        (year, month, day) => {
          const iso = `${year}-${pad2(month)}-${pad2(day)}`;
          const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
          const expectedValid = day <= daysInMonth;

          expect(isValidIsoCalendarDate(iso)).toBe(expectedValid);
          expect(formatIsoDateBr(iso)).toBe(`${pad2(day)}/${pad2(month)}/${year}`);
        },
      ),
      { numRuns: 300 },
    );
  });
});
