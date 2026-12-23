import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CURRENCY_CODE,
  DEFAULT_LOCALE,
  formatCentsBrl,
  formatFileSizeBr,
  formatIsoDateBr,
  maskBrlCurrencyInput,
  parseBrlInputToCents,
  shiftYearMonth,
  splitInstallmentCents,
} from './index.js';

describe('shared constants and BRL helpers', () => {
  it('defines BRL and pt-BR defaults for v1', () => {
    expect(DEFAULT_CURRENCY_CODE).toBe('BRL');
    expect(DEFAULT_LOCALE).toBe('pt-BR');
  });

  it('formats integer cents to pt-BR BRL currency', () => {
    const formatted = formatCentsBrl(123456);
    expect(formatted).toContain('1.234,56');
    expect(formatted).toContain('R$');
  });

  it('parses pt-BR and decimal strings into exact integer cents without float drift', () => {
    expect(parseBrlInputToCents('1.234,56')).toBe(123456);
    expect(parseBrlInputToCents('R$ 50,00')).toBe(5000);
    expect(parseBrlInputToCents('-10,05')).toBe(-1005);
    expect(parseBrlInputToCents('19.99')).toBe(1999);
    expect(parseBrlInputToCents('0,10')! + parseBrlInputToCents('0,20')!).toBe(30);
    expect(parseBrlInputToCents('0')).toBe(0);
    expect(parseBrlInputToCents('abc')).toBeNull();
    expect(parseBrlInputToCents('10,123')).toBeNull();
  });

  it('masks typed digits into pt-BR BRL currency with thousands separators', () => {
    const masked = maskBrlCurrencyInput('R$ 250000');
    expect(masked.cents).toBe(250000);
    expect(masked.formatted).toContain('2.500,00');
    expect(maskBrlCurrencyInput('-123456').cents).toBe(-123456);
    expect(maskBrlCurrencyInput('').cents).toBe(0);
  });

  it('formats ISO dates as pt-BR DD/MM/YYYY, file sizes, and shifts YearMonth cleanly', () => {
    expect(formatIsoDateBr('2026-03-08')).toBe('08/03/2026');
    expect(formatIsoDateBr('invalid')).toBe('invalid');
    expect(formatFileSizeBr(512)).toBe('512 B');
    expect(formatFileSizeBr(2048)).toBe('2 KB');
    expect(formatFileSizeBr(1024 * 1024 * 2.5)).toBe('2,5 MB');
    expect(shiftYearMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftYearMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
  });

  it('splits installment cents deterministically with exact sum across edge cases', () => {
    // R$ 100,00 in 3x
    const split100x3 = splitInstallmentCents(10000, 3);
    expect(split100x3).toEqual([3334, 3333, 3333]);
    expect(split100x3.reduce((a, b) => a + b, 0)).toBe(10000);

    // R$ 1.000,00 in 7x
    const split1000x7 = splitInstallmentCents(100000, 7);
    expect(split1000x7).toEqual([14290, 14285, 14285, 14285, 14285, 14285, 14285]);
    expect(split1000x7.reduce((a, b) => a + b, 0)).toBe(100000);

    // R$ 0,05 in 2x
    const split5x2 = splitInstallmentCents(5, 2);
    expect(split5x2).toEqual([3, 2]);
    expect(split5x2.reduce((a, b) => a + b, 0)).toBe(5);

    // Exact division: R$ 1.200,00 in 12x
    const split1200x12 = splitInstallmentCents(120000, 12);
    expect(split1200x12).toHaveLength(12);
    expect(split1200x12.every((v) => v === 10000)).toBe(true);

    // Invalid inputs
    expect(() => splitInstallmentCents(10000, 1)).toThrow(RangeError);
    expect(() => splitInstallmentCents(10000, 121)).toThrow(RangeError);
    expect(() => splitInstallmentCents(1, 2)).toThrow(RangeError);
    expect(() => splitInstallmentCents(0, 2)).toThrow(RangeError);
    expect(() => splitInstallmentCents(10.5, 2)).toThrow(RangeError);
  });
});
