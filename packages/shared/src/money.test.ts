import { describe, expect, it } from 'vitest';
import {
  MAX_MONEY_CENTS,
  MIN_MONEY_CENTS,
  addMoney,
  assertSameCurrency,
  calculatePercentageSplitCents,
  createMoney,
  formatDateTimeInTimeZone,
  formatMoneyCents,
  getTodayIsoDate,
  isSafeMoneyCents,
  isValidCurrencyCode,
  isValidIanaTimeZone,
  maskCurrencyInput,
  parseCurrencyInputToCents,
  safeAddCents,
  safeSubtractCents,
  safeSumCents,
  subtractMoney,
  sumMoney,
  toCurrencyCode,
  toMoneyCents,
  toNonNegativeMoneyCents,
  toPositiveMoneyCents,
  toSafeIntegerCents,
} from './index.js';

describe('safe money primitives, currency-as-data, and explicit timezones (Issue #20)', () => {
  it('enforces branded MoneyCents and single domain ceiling', () => {
    expect(toMoneyCents(0)).toBe(0);
    expect(toMoneyCents(MAX_MONEY_CENTS)).toBe(MAX_MONEY_CENTS);
    expect(toMoneyCents(MIN_MONEY_CENTS)).toBe(MIN_MONEY_CENTS);
    expect(toPositiveMoneyCents(1)).toBe(1);
    expect(toNonNegativeMoneyCents(0)).toBe(0);

    expect(isSafeMoneyCents(12345)).toBe(true);
    expect(isSafeMoneyCents(MAX_MONEY_CENTS + 1)).toBe(false);
    expect(isSafeMoneyCents(MIN_MONEY_CENTS - 1)).toBe(false);
    expect(isSafeMoneyCents(12.34)).toBe(false);
    expect(isSafeMoneyCents(Number.NaN)).toBe(false);

    expect(() => toMoneyCents(MAX_MONEY_CENTS + 1)).toThrow(RangeError);
    expect(() => toMoneyCents(MIN_MONEY_CENTS - 1)).toThrow(RangeError);
    expect(() => toMoneyCents(Number.MAX_SAFE_INTEGER + 1)).toThrow(RangeError);
    expect(() => toMoneyCents(10.5)).toThrow(RangeError);
    expect(() => toPositiveMoneyCents(0)).toThrow(RangeError);
    expect(() => toPositiveMoneyCents(-10)).toThrow(RangeError);
    expect(() => toNonNegativeMoneyCents(-1)).toThrow(RangeError);
  });

  it('parses DB/wire integer cents safely and rejects values outside safe integer bounds', () => {
    expect(toSafeIntegerCents(5000)).toBe(5000);
    expect(toSafeIntegerCents('5000')).toBe(5000);
    expect(toSafeIntegerCents('-123456')).toBe(-123456);
    expect(toSafeIntegerCents(5000n)).toBe(5000);
    expect(toSafeIntegerCents(String(Number.MAX_SAFE_INTEGER))).toBe(Number.MAX_SAFE_INTEGER);
    expect(toSafeIntegerCents(String(Number.MIN_SAFE_INTEGER))).toBe(Number.MIN_SAFE_INTEGER);

    expect(() => toSafeIntegerCents('9007199254740992')).toThrow(RangeError);
    expect(() => toSafeIntegerCents('-9007199254740992')).toThrow(RangeError);
    expect(() => toSafeIntegerCents(9007199254740992n)).toThrow(RangeError);
    expect(() => toSafeIntegerCents(Number.MAX_SAFE_INTEGER + 2)).toThrow(RangeError);
    expect(() => toSafeIntegerCents('12.34')).toThrow(RangeError);
    expect(() => toSafeIntegerCents('not-a-number')).toThrow(RangeError);
  });

  it('guards safe addition, subtraction, and sums against silent overflow', () => {
    expect(safeAddCents(100, 250)).toBe(350);
    expect(safeSubtractCents(100, 250)).toBe(-150);
    expect(safeSumCents([100, 200, -50])).toBe(250);

    expect(() => safeAddCents(Number.MAX_SAFE_INTEGER, 1)).toThrow(RangeError);
    expect(() => safeSubtractCents(Number.MIN_SAFE_INTEGER, 1)).toThrow(RangeError);
    expect(() => safeSumCents([Number.MAX_SAFE_INTEGER, 1])).toThrow(RangeError);
    expect(() => safeAddCents(1.5, 2)).toThrow(RangeError);
  });

  it('treats currency as explicit data in Money arithmetic and rejects currency mismatches', () => {
    expect(isValidCurrencyCode('USD')).toBe(true);
    expect(isValidCurrencyCode('usd')).toBe(false);
    expect(toCurrencyCode(' eur ')).toBe('EUR');
    expect(() => toCurrencyCode('US')).toThrow(RangeError);

    const usdA = createMoney(1500, 'USD');
    const usdB = createMoney(2500, 'USD');
    const eurA = createMoney(1000, 'EUR');

    expect(addMoney(usdA, usdB)).toEqual({ amountCents: 4000, currencyCode: 'USD' });
    expect(subtractMoney(usdB, usdA)).toEqual({ amountCents: 1000, currencyCode: 'USD' });
    expect(sumMoney([usdA, usdB], 'USD')).toEqual({ amountCents: 4000, currencyCode: 'USD' });

    expect(() => assertSameCurrency('BRL', 'USD')).toThrow(RangeError);
    expect(() => addMoney(usdA, eurA)).toThrow(RangeError);
    expect(() => sumMoney([usdA, eurA], 'USD')).toThrow(RangeError);
  });

  it('formats, masks, and parses multi-currency values without assuming BRL', () => {
    const usd = formatMoneyCents(123456, 'USD', 'en-US');
    expect(usd).toContain('$');
    expect(usd).toContain('1,234.56');

    const eur = formatMoneyCents(123456, 'EUR', 'pt-BR');
    expect(eur).toContain('€');
    expect(eur).toContain('1.234,56');

    expect(() => formatMoneyCents(Number.MAX_SAFE_INTEGER + 1, 'USD')).toThrow(RangeError);

    const maskedUsd = maskCurrencyInput('250000', 'USD', 'en-US');
    expect(maskedUsd.cents).toBe(250000);
    expect(maskedUsd.formatted).toContain('2,500.00');

    // Clamps digits beyond MAX_MONEY_CENTS instead of resetting to 0 or overflowing
    const capped = maskCurrencyInput('9999999999999999', 'USD', 'en-US');
    expect(capped.cents).toBe(MAX_MONEY_CENTS);

    expect(parseCurrencyInputToCents('US$ 1.234,56')).toBe(123456);
    expect(parseCurrencyInputToCents('EUR 99,50')).toBe(9950);
    expect(parseCurrencyInputToCents('€ 42,00')).toBe(4200);
    expect(parseCurrencyInputToCents('9999999999999,99')).toBeNull();
  });

  it('handles percentage splits accurately near MAX_MONEY_CENTS without intermediate overflow', () => {
    const shares = calculatePercentageSplitCents(MAX_MONEY_CENTS, [3334, 3333, 3333]);
    expect(shares.reduce((a, b) => a + b, 0)).toBe(MAX_MONEY_CENTS);
  });

  it('computes calendar dates and timestamps using explicit IANA timezones', () => {
    expect(isValidIanaTimeZone('America/Sao_Paulo')).toBe(true);
    expect(isValidIanaTimeZone('UTC')).toBe(true);
    expect(isValidIanaTimeZone('Asia/Tokyo')).toBe(true);
    expect(isValidIanaTimeZone('Invalid/Zone')).toBe(false);
    expect(isValidIanaTimeZone('')).toBe(false);

    // 2026-04-01T01:30:00Z is still 2026-03-31 in America/Sao_Paulo (-03:00),
    // 2026-04-01 in UTC, and 2026-04-01 in Asia/Tokyo (+09:00)
    const instant = new Date('2026-04-01T01:30:00.000Z');
    expect(getTodayIsoDate('America/Sao_Paulo', instant)).toBe('2026-03-31');
    expect(getTodayIsoDate('UTC', instant)).toBe('2026-04-01');
    expect(getTodayIsoDate('Asia/Tokyo', instant)).toBe('2026-04-01');

    expect(() => getTodayIsoDate('Mars/Olympus', instant)).toThrow(RangeError);
    expect(formatDateTimeInTimeZone('2026-04-01T01:30:00.000Z', 'UTC', 'pt-BR')).toContain('01/04/2026');
  });
});
